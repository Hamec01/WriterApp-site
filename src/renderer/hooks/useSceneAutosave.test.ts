import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveHistory, autosaveScene as writeText } from '../services/fileService';
import { useSceneAutosave } from './useSceneAutosave';

vi.mock('../services/fileService', () => ({
  autosaveScene: vi.fn(),
  saveHistory: vi.fn(),
}));

async function advance(ms: number) {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms); });
}

describe('scene autosave', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.mocked(writeText).mockReset().mockResolvedValue();
    vi.mocked(saveHistory).mockReset().mockResolvedValue(1);
  });

  afterEach(async () => {
    cleanup();
    await advance(0);
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('saves only the latest edit after two seconds of inactivity', async () => {
    const { result } = renderHook(() => useSceneAutosave('a.html'));
    act(() => result.current.schedule('first'));
    await advance(1500);
    act(() => result.current.schedule('latest'));
    await advance(1999);
    expect(writeText).not.toHaveBeenCalled();
    await advance(1);
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText).toHaveBeenCalledWith('a.html', 'latest');
    expect(saveHistory).toHaveBeenCalledTimes(1);
    expect(saveHistory).toHaveBeenCalledWith('a.html', 'latest');
    expect(result.current.status).toBe('saved');
  });

  it('flushes edits to the outgoing scene when switching before the timer fires', async () => {
    const { result, rerender } = renderHook(({ path }) => useSceneAutosave(path), {
      initialProps: { path: 'a.html' },
    });
    act(() => result.current.schedule('A edited'));
    rerender({ path: 'b.html' });
    await advance(0);
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText).toHaveBeenCalledWith('a.html', 'A edited');
    act(() => result.current.schedule('B edited'));
    await advance(2000);
    expect(writeText).toHaveBeenLastCalledWith('b.html', 'B edited');
    expect(writeText).toHaveBeenCalledTimes(2);
  });

  it('flushes edits on unmount', async () => {
    const { result, unmount } = renderHook(() => useSceneAutosave('a.html'));
    act(() => result.current.schedule('final edit'));
    unmount();
    await advance(0);
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText).toHaveBeenCalledWith('a.html', 'final edit');
  });

  it('manual save cancels the debounce and shares an identical in-flight save', async () => {
    let finish!: () => void;
    vi.mocked(writeText).mockImplementationOnce(() => new Promise<void>((resolve) => { finish = resolve; }));
    const { result } = renderHook(() => useSceneAutosave('a.html'));
    act(() => result.current.schedule('draft'));
    let first!: Promise<void>;
    let second!: Promise<void>;
    act(() => {
      first = result.current.saveNow('draft');
      second = result.current.saveNow('draft');
    });
    await advance(0);
    expect(result.current.status).toBe('saving');
    expect(writeText).toHaveBeenCalledTimes(1);
    await act(async () => { finish(); await Promise.all([first, second]); });
    await advance(30000);
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(saveHistory).toHaveBeenCalledTimes(1);
  });

  it('serializes writes and keeps edits made while a save is in flight', async () => {
    let finish!: () => void;
    vi.mocked(writeText).mockImplementationOnce(() => new Promise<void>((resolve) => { finish = resolve; }));
    const { result } = renderHook(() => useSceneAutosave('a.html'));
    act(() => result.current.schedule('old'));
    await advance(2000);
    act(() => result.current.schedule('new'));
    await advance(2000);
    expect(writeText).toHaveBeenCalledTimes(1);
    await act(async () => { finish(); });
    await advance(0);
    expect(writeText).toHaveBeenNthCalledWith(1, 'a.html', 'old');
    expect(writeText).toHaveBeenNthCalledWith(2, 'a.html', 'new');
    expect(saveHistory).toHaveBeenLastCalledWith('a.html', 'new');
    expect(result.current.status).toBe('saved');
  });

  it('reports a failed write and retries without another edit', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(writeText).mockRejectedValueOnce(new Error('disk full'));
    const { result } = renderHook(() => useSceneAutosave('a.html'));
    act(() => result.current.schedule('keep this'));
    await advance(2000);
    expect(result.current.status).toBe('error');
    expect(saveHistory).not.toHaveBeenCalled();
    await advance(28000);
    expect(writeText).toHaveBeenCalledTimes(2);
    expect(writeText).toHaveBeenLastCalledWith('a.html', 'keep this');
    expect(result.current.status).toBe('saved');
  });

  it('propagates manual save failures and allows a later successful save', async () => {
    vi.mocked(writeText).mockRejectedValueOnce(new Error('read only'));
    const { result } = renderHook(() => useSceneAutosave('a.html'));
    await act(async () => {
      await expect(result.current.saveNow('draft')).rejects.toThrow('read only');
    });
    expect(result.current.status).toBe('error');
    await act(async () => { await result.current.saveNow('draft'); });
    expect(result.current.status).toBe('saved');
  });

  it('saves during continuous typing using the thirty-second safety interval', async () => {
    const { result } = renderHook(() => useSceneAutosave('a.html'));
    for (let second = 0; second < 30; second++) {
      act(() => result.current.schedule(`edit ${second}`));
      await advance(1000);
    }
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText).toHaveBeenCalledWith('a.html', 'edit 29');
  });

  it('does not save without an active scene', async () => {
    const { result } = renderHook(() => useSceneAutosave(null));
    act(() => result.current.schedule('orphaned text'));
    await act(async () => { await result.current.saveNow('orphaned text'); });
    await advance(30000);
    expect(writeText).not.toHaveBeenCalled();
  });

  it('does not recreate a deleted scene when a pending save or unmount follows', async () => {
    const { result, unmount } = renderHook(() => useSceneAutosave('deleted.html'));
    act(() => result.current.schedule('pending edit'));
    act(() => result.current.discard('deleted.html'));
    unmount();
    await advance(30000);
    expect(writeText).not.toHaveBeenCalled();
  });
});
