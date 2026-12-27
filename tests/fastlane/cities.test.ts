import assert from 'node:assert/strict';
import { test } from 'node:test';
import { city } from '../../server/fastlane/cities.ts';

test('an Indian city the ear has written another way is meant; a place that is only like one, or lies elsewhere, stays', () => {
  for (const [h, c] of [['Campoor', 'Kanpur'], ['Agro', 'Agra'], ['Luck now', 'Lucknow'], ['Delly', 'Delhi'], ['Poona', 'Pune'], ['Waranasi', 'Varanasi'], ['Nag poor', 'Nagpur'], ['Indoor', 'Indore'], ['Jaypur', 'Jaipur'], ['Gorakpur', 'Gorakhpur'], ['Kolcata', 'Kolkata'], ['Rishikesh', 'Rishikesh'], ['mumbai', 'mumbai']] as const) assert.equal(city(h), c, h);
  for (const s of ['Paris', 'London', 'Kyoto', 'China', 'Rome', 'Kempegowda airport', 'my home', 'Bali', 'Cologne', 'Cambridge', 'Canberra', 'New York', 'Tokyo', 'Dubai', 'Singapore', 'Nepal', 'Bhutan', 'Java', 'Kabul', 'Lahore', 'Goa', 'Salem', 'Boston', 'Jordan', 'Madrid', 'Cannes', 'Cairo', 'the station', 'college', 'Harvard', 'Manila', 'Munich', 'Moscow', 'Sydney', 'Oxford']) assert.equal(city(s), s, s);
});
