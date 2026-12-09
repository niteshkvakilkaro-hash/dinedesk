import { describe, expect, it } from 'vitest';
import type { MenuCategory, MenuItem } from '../types';
import { findDishes, recommend, topicOf } from './bot';

const item = (id: number, name: string, extra: Partial<MenuItem> = {}) => ({ id, name, is_available: true, is_bestseller: false, is_chefs_special: false, food_type: 'veg', image: null, ...extra }) as unknown as MenuItem;
const menu = [
  { id: 1, name: 'Starters', items: [item(1, 'Paneer Tikka', { is_bestseller: true }), item(2, 'Chicken Tikka', { food_type: 'non_veg' })] },
  { id: 2, name: 'Desserts', items: [item(3, 'Kesar Kulfi'), item(4, 'Gulab Jamun', { is_available: false })] },
] as unknown as MenuCategory[];

describe('website assistant', () => {
  it('understands common questions in English, Hindi and Hinglish', () => {
    expect(topicOf('What time do you open?')).toBe('hours');
    expect(topicOf('restaurant kab khulta hai')).toBe('hours');
    expect(topicOf('आपका पता क्या है')).toBe('location');
    expect(topicOf('do you have jain food')).toBe('veg');
    expect(topicOf('can I book a table for 4')).toBe('book');
    expect(topicOf('home delivery available?')).toBe('delivery');
    expect(topicOf('any discount code')).toBe('offers');
    expect(topicOf('hii')).toBe('hello');
    expect(topicOf('where is my order?')).toBe('track');
    expect(topicOf('mera order kab aayega')).toBe('track');
    expect(topicOf('where are you located')).toBe('location');
    expect(topicOf('xyz')).toBeNull();
  });

  it('finds dishes by name, skipping ones that are sold out', () => {
    expect(findDishes(menu, 'tikka').map((i) => i.id)).toEqual([1, 2]);
    expect(findDishes(menu, 'kulfi price').map((i) => i.id)).toEqual([3]);
    expect(findDishes(menu, 'gulab jamun')).toEqual([]);
    expect(findDishes(menu, 'dessert').map((i) => i.id)).toEqual([3]);
  });

  it('recommends bestsellers first, veg only when asked', () => {
    expect(recommend(menu)[0].id).toBe(1);
    expect(recommend(menu, true).map((i) => i.id)).toEqual([1, 3]);
  });
});
