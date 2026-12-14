import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { vi, describe, it, expect } from 'vitest';
import CategoryAccordion from '../CategoryAccordion';
import { TranslationProvider } from '../../i18n/TranslationContext';

const categories = [
  { id: 'places', name: 'места', color: '#ffd700' },
  { id: 'people', name: 'персонаж', color: '#ffddaa' }
];
const items = Array.from({ length: 60 }).map((_, i) => ({ id: String(i + 1), type: 'term', title: `Term ${i + 1}`, category: i % 2 === 0 ? 'places' : 'people' }));

describe('CategoryAccordion extra', () => {
  it('persists open state to localStorage and expand/collapse all works', () => {
    const onEdit = vi.fn();
    const onDelete = vi.fn();
    const onOpenImage = vi.fn();

    // clear localStorage
    localStorage.removeItem('kb_open_DemoBook');

    const { rerender } = render(
      <TranslationProvider>
        <CategoryAccordion categories={categories} items={items as any} bookName="DemoBook" onEdit={onEdit} onDelete={onDelete} onOpenImage={onOpenImage} />
      </TranslationProvider>
    );

    // expand first category
    const header = screen.getByText('места');
    fireEvent.click(header);
    // check localStorage updated
    const raw = localStorage.getItem('kb_open_DemoBook');
    expect(raw).toBeTruthy();
    const parsed = JSON.parse(raw || '{}');
    expect(parsed['places']).toBeTruthy();

    // test expand all command
    rerender(
      <TranslationProvider>
        <CategoryAccordion categories={categories} items={items as any} bookName="DemoBook" onEdit={onEdit} onDelete={onDelete} onOpenImage={onOpenImage} expandCommand={'expand'} />
      </TranslationProvider>
    );
    const raw2 = JSON.parse(localStorage.getItem('kb_open_DemoBook') || '{}');
    expect(raw2['places']).toBeTruthy();
    expect(raw2['people']).toBeTruthy();

    // test collapse all
    rerender(
      <TranslationProvider>
        <CategoryAccordion categories={categories} items={items as any} bookName="DemoBook" onEdit={onEdit} onDelete={onDelete} onOpenImage={onOpenImage} expandCommand={'collapse'} />
      </TranslationProvider>
    );
    const raw3 = JSON.parse(localStorage.getItem('kb_open_DemoBook') || '{}');
    expect(Object.keys(raw3).length).toBe(0);
  });
});
