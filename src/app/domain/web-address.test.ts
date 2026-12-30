import { expect, it } from 'vitest';
import { readWebAddress } from './web-address';

it.each([
  ['https://site.example/a?b=c#d', 'https://site.example/a?b=c#d'],
  [' www.site.example/a ', 'https://www.site.example/a'],
  ['http://nas:8080', 'http://nas:8080/'],
  ['site.example:8080', 'https://site.example:8080/'],
])('accepte %s', (text, url) => {
  expect(readWebAddress(text)).toBe(url);
});

it.each([
  '',
  'forum',
  'deux mots.fr',
  'javascript:alert(1)',
  'javascript://site.example/%0aalert(1)',
  'data:text/html,a.b',
  'mailto:camille@site.example',
  'magnet:?xt=urn',
  'file:///etc/passwd',
])('refuse « %s »', (text) => {
  expect(readWebAddress(text)).toBe('');
});
