import React from 'react';
import CategoryAccordion from './CategoryAccordion';

export default {
  title: 'Knowledge/CategoryAccordion',
  component: CategoryAccordion,
};

const categories = [
  { id: 'places', name: 'Places', color: '#ffd700' },
  { id: 'people', name: 'People', color: '#ffddaa' },
  { id: 'items', name: 'Items', color: '#aaffdd' },
];
const items = [
  { id: '1', type: 'term', title: 'Artalon', category: 'places', image: undefined },
  { id: '2', type: 'term', title: 'Gernik', category: 'people', image: undefined },
  { id: '3', type: 'term', title: 'Sword of Wind', category: 'items', image: undefined },
];

export const Default = () => (
  <div style={{ width: 300 }}>
    <CategoryAccordion categories={categories} items={items as any} bookName="DemoBook" onEdit={() => {}} onDelete={() => {}} onOpenImage={() => {}} />
  </div>
);
