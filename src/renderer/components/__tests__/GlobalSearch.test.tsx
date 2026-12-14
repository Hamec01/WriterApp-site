import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import GlobalSearch from '../GlobalSearch';
import { TranslationProvider } from '../../i18n/TranslationContext';

afterEach(cleanup);
const view = (path: string | null) => <TranslationProvider><GlobalSearch bookName="Book" activeScenePath={path} /></TranslationProvider>;

describe('selected scene search', () => {
  it('searches punctuation literally instead of interpreting regular expressions', async () => {
    window.api = { readFile: vi.fn().mockResolvedValue({ success: true, data: '<p>Точка. (черновик) и ещё строка</p>' }) } as any;
    render(view('Book/chapters/scene.html'));
    const input = screen.getByPlaceholderText('Поиск по всем сценам...');
    for (const query of ['.', '(черновик)']) {
      fireEvent.change(input, { target: { value: query } });
      fireEvent.click(screen.getByRole('button', { name: 'Поиск' }));
      await screen.findByText('Найдено: 1 (1/1)');
    }
  });
  it('searches immediately when opened after a scene has already been selected', async () => {
    window.api = { readFile: vi.fn().mockResolvedValue({ success: true, data: '<p>Дракон и ещё дракон</p>' }) } as any;
    render(view('Book/chapters/scene.html'));
    const input = screen.getByPlaceholderText('Поиск по всем сценам...') as HTMLInputElement;
    expect(input.disabled).toBe(false);
    fireEvent.change(input, { target: { value: 'дракон' } });
    fireEvent.click(screen.getByRole('button', { name: 'Поиск' }));
    await screen.findByText('Найдено: 2 (1/2)');
    expect(window.api.readFile).toHaveBeenCalledWith('Book/chapters/scene.html');
  });

  it('clears results on scene change and ignores the previous scene response', async () => {
    let finish!: (value: any) => void;
    window.api = { readFile: vi.fn().mockImplementation(() => new Promise(resolve => { finish = resolve; })) } as any;
    const { rerender } = render(view('Book/one.html'));
    fireEvent.change(screen.getByPlaceholderText('Поиск по всем сценам...'), { target: { value: 'dragon' } });
    fireEvent.click(screen.getByRole('button', { name: 'Поиск' }));
    await waitFor(() => expect(window.api.readFile).toHaveBeenCalled());
    rerender(view(null));
    await act(async () => { finish({ success: true, data: '<p>dragon</p>' }); });
    expect(screen.queryByText(/Найдено:/)).toBeNull();
    expect((screen.getByPlaceholderText('Поиск по всем сценам...') as HTMLInputElement).disabled).toBe(true);
  });
});
