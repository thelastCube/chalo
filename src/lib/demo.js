import { addDays, weekendOf } from './dates.js';
import { FROM_HOME } from './timeline.js';

/**
 * A made-up but plausible Delhi fortnight, dated from today so it always lands
 * on the coming weekends. Everything carries `demo: true` (things) or lives in
 * the returned `days` / `extraDays`, so it can all be cleared later.
 */
export const DEMO_VERSION = 3;

export function buildDemo(today) {
  let sat = weekendOf(today);
  if (sat < today) sat = addDays(sat, 7); // already Sunday or later: use the next weekend
  const sun = addDays(sat, 1);
  const sat2 = addDays(sat, 7);
  const fri2 = addDays(sat, 6);
  const sun2 = addDays(sat, 8);
  const sat3 = addDays(sat, 14);
  const sun3 = addDays(sat, 15);

  const T = (id, t) => ({ id: `demo-${id}`, demo: true, created: 0, ...t });
  const list = [
    // this Saturday: gardens, coffee, a show, a film
    T('lodhi', { title: 'Morning walk, Lodhi Garden', kind: 'space', place: 'Lodhi Garden', lat: 28.5931, lng: 77.2197, start: '06:00', end: '19:30', mins: 75, notes: 'Bring the film camera.' }),
    T('coffee', { title: 'Breakfast at Khan Market', kind: 'food', place: 'Khan Market', lat: 28.6002, lng: 77.227, start: '08:30', end: '23:00', mins: 60 }),
    T('photo', { title: 'Street photography show', kind: 'space', place: 'Bikaner House', lat: 28.6105, lng: 77.2295, to: addDays(sat, 15), start: '11:00', end: '19:00', mins: 90, url: 'https://example.com/photo-show' }),
    T('film', { title: 'Restored classics: film night', kind: 'event', place: 'India Habitat Centre', lat: 28.5893, lng: 77.2252, from: sat, start: '19:00', end: '21:15', notes: 'Free, first come. Get there by 6:40.' }),
    // this Sunday: an early walk in Mehrauli, then south Delhi
    T('walk', { title: 'Mehrauli heritage walk', kind: 'event', place: 'Mehrauli Archaeological Park', lat: 28.5195, lng: 77.1869, from: sun, start: '08:00', end: '10:30', url: 'https://example.com/heritage-walk' }),
    T('hkv', { title: 'Lake and ruins, Hauz Khas', kind: 'space', place: 'Hauz Khas Deer Park', lat: 28.5535, lng: 77.194, start: '05:00', end: '19:00', mins: 60 }),
    T('knma', { title: 'New show at KNMA', kind: 'space', place: 'Kiran Nadar Museum of Art, Saket', lat: 28.5286, lng: 77.2195, start: '10:30', end: '18:30', mins: 90 }),
    // next weekend: a Friday evening and a Saturday out
    T('mic', { title: 'Poetry open mic', kind: 'event', place: 'Shahpur Jat', lat: 28.5495, lng: 77.217, from: fri2, start: '19:30', end: '22:00' }),
    T('pottery', { title: 'Wheel pottery for beginners', kind: 'workshop', place: 'Studio in Shahpur Jat', lat: 28.5489, lng: 77.2162, from: sat2, start: '11:00', end: '14:00', notes: 'Pay on the day. Wear old clothes.' }),
    T('haat', { title: 'Dilli Haat crafts', kind: 'space', place: 'Dilli Haat, INA', lat: 28.5733, lng: 77.2088, start: '10:30', end: '22:00', mins: 120 }),
    T('sunder', { title: 'Sunder Nursery picnic', kind: 'space', place: 'Sunder Nursery', lat: 28.5933, lng: 77.244, start: '07:00', end: '18:00', mins: 150 }),
    T('murals', { title: 'Lodhi Colony murals', kind: 'space', place: 'Lodhi Art District', lat: 28.588, lng: 77.224, mins: 60 }),
    T('piano', { title: 'Late set at Piano Man', kind: 'event', place: 'Piano Man, Safdarjung', lat: 28.5617, lng: 77.195, from: sat2, start: '20:30', end: '23:00' }),
    T('cp', { title: 'Evening in Connaught Place', kind: 'space', place: 'Connaught Place', lat: 28.6315, lng: 77.2167, mins: 90 }),
    // the weekend after: Old Delhi, then Nizamuddin
    T('jama', { title: 'Jama Masjid at sunrise', kind: 'space', place: 'Jama Masjid', lat: 28.6507, lng: 77.2334, start: '07:00', end: '12:00', mins: 60 }),
    T('khari', { title: 'Spice market, Khari Baoli', kind: 'space', place: 'Khari Baoli', lat: 28.6575, lng: 77.2205, start: '09:00', end: '19:00', mins: 60 }),
    T('redfort', { title: 'Red Fort', kind: 'space', place: 'Red Fort', lat: 28.6562, lng: 77.241, start: '09:30', end: '16:30', mins: 120 }),
    T('humayun', { title: "Humayun's Tomb", kind: 'space', place: "Humayun's Tomb", lat: 28.5933, lng: 77.2507, start: '06:00', end: '18:00', mins: 90 }),
    T('zoo', { title: 'The zoo', kind: 'space', place: 'National Zoological Park', lat: 28.6066, lng: 77.2433, start: '09:00', end: '16:30', mins: 120 }),
    T('qila', { title: 'Purana Qila boating', kind: 'space', place: 'Purana Qila', lat: 28.6096, lng: 77.2437, start: '07:00', end: '17:00', mins: 60 }),
    T('karim', { title: "Dinner at Karim's", kind: 'food', place: 'Nizamuddin West', lat: 28.5906, lng: 77.2425, start: '12:00', end: '23:00', mins: 75 }),
    T('qawwali', { title: 'Evening qawwali, Nizamuddin', kind: 'event', place: 'Nizamuddin Dargah', lat: 28.5913, lng: 77.2421, from: sun3, start: '18:00', end: '19:30' }),
    // still on the platform
    T('triveni', { title: 'Group show at Triveni', kind: 'space', place: 'Triveni Kala Sangam', lat: 28.6247, lng: 77.234, to: addDays(sun2, 14), start: '10:00', end: '20:00' }),
    T('zine', { title: 'Zine-making workshop', kind: 'workshop', from: sun2, start: '15:00', end: '18:00', notes: 'Venue sent after RSVP.' }),
    T('paranthe', { title: 'Paranthe in Chandni Chowk', kind: 'food', place: 'Paranthe Wali Gali', lat: 28.6562, lng: 77.23, mins: 60 }),
    T('jazz', { title: 'Someone said: a rooftop jazz night', kind: 'other' }),
    T('missed', { title: 'Textile fair (closed)', kind: 'space', place: 'Pragati Maidan', lat: 28.6185, lng: 77.2433, from: addDays(today, -20), to: addDays(today, -3) }),
    T('baoli', { title: 'Agrasen ki Baoli', kind: 'space', place: 'Hailey Road', lat: 28.6264, lng: 77.2246, visited: addDays(today, -7) }),
  ];
  const things = Object.fromEntries(list.map((t) => [t.id, t]));
  const stops = (ids) => ids.map((id) => ({ id: `demo-s-${id}`, thing: `demo-${id}` }));
  const alt = (ids) => ids.map((id) => ({ id: `demo-b-${id}`, thing: `demo-${id}` }));
  // every kind of Plan B, so you can see how each one draws
  const days = {
    // one stop swapped for another, rejoining the line
    [sat]: {
      name: 'gardens & a film',
      leave: '07:30',
      stops: stops(['lodhi', 'coffee', 'photo', 'sunder', 'film']),
      branch: { name: 'If it rains', from: 'demo-s-photo', rejoin: 'demo-s-film', stops: alt(['triveni']) },
    },
    // a shortcut: no stops of its own, it just skips one
    [sun]: {
      name: 'south side',
      stops: stops(['walk', 'hkv', 'knma']),
      branch: { name: 'If it’s too hot', from: 'demo-s-walk', rejoin: 'demo-s-knma', stops: [] },
    },
    // a single stop, no Plan B
    [fri2]: { stops: stops(['mic']) },
    // a branch that never comes back: a different evening to end the day
    [sat2]: {
      name: 'clay & crafts',
      stops: stops(['pottery', 'haat', 'cp']),
      branch: { name: 'Out late instead', from: 'demo-s-haat', rejoin: null, stops: alt(['murals', 'piano']) },
    },
    // already switched: the spice market is the plan now, the parathas wait on the siding
    [sun2]: {
      name: 'old delhi',
      leave: '06:15',
      stops: stops(['jama', 'khari', 'redfort']),
      branch: { name: 'The spice market', from: 'demo-s-jama', rejoin: 'demo-s-redfort', flipped: true, stops: alt(['paranthe']) },
    },
    // a long way round: two stops in place of one, back much later
    [sat3]: {
      name: 'nizamuddin',
      stops: stops(['humayun', 'sunder', 'karim']),
      branch: { name: 'If friends come', from: 'demo-s-humayun', rejoin: 'demo-s-karim', stops: alt(['zoo', 'qila']) },
    },
    // forks at home: two ways to start the day, meeting for the qawwali
    [sun3]: {
      stops: stops(['coffee', 'knma', 'qawwali']),
      branch: { name: 'Lodhi instead', from: FROM_HOME, rejoin: 'demo-s-qawwali', stops: alt(['lodhi', 'murals']) },
    },
  };
  return { things, days, extraDays: [fri2] };
}
