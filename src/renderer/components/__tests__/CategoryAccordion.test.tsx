import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { vi, describe, it, expect } from 'vitest';
import CategoryAccordion from '../CategoryAccordion';
import { TranslationProvider } from '../../i18n/TranslationContext';

const categories = [
  { id: 'places', name: 'места', color: '#ffd700' },
  { id: 'people', name: 'персонаж', color: '#ffddaa' }
];
const items = [
  { id: '1', type: 'term', title: 'Арталон', category: 'places', image: undefined },
  { id: '2', type: 'term', title: 'Герник', category: 'people', image: undefined }
];

describe('CategoryAccordion', () => {
  it('renders categories and toggles open state', async () => {
    const onEdit = vi.fn();
    const onDelete = vi.fn();
    const onOpenImage = vi.fn();

    render(
      <TranslationProvider>
        <CategoryAccordion categories={categories} items={items as any} bookName="DemoBook" onEdit={onEdit} onDelete={onDelete} onOpenImage={onOpenImage} />
      </TranslationProvider>
    );

    // headers should render
    expect(screen.getByText('места')).toBeTruthy();
    expect(screen.getByText('персонаж')).toBeTruthy();

    // toggle first
    const header = screen.getByText('места');
    fireEvent.click(header);

    // item should be visible
    expect(screen.getByText('Арталон')).toBeTruthy();
  });
});
