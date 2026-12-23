// Pin Drop's places. `answer` is what the reveal says; `lat`, `lon` where it is; `within` (km) makes a big
// place (an island, a region) a full score anywhere inside it. Question: three lines of 14.
import type { MapId } from './maps';
import type { Theme } from './themes';

export interface Pin {
  level: 1 | 2 | 3;
  question: string;
  answer: string;
  map: MapId;
  lat: number;
  lon: number;
  within?: number;
}
const pin = (level: 1 | 2 | 3, question: string, answer: string, map: MapId, lat: number, lon: number, within?: number): Pin => ({ level, question, answer, map, lat, lon, ...(within ? { within } : {}) });

export const PINS: Readonly<Record<Theme, readonly Pin[]>> = {
  geography: [
    pin(1, 'Where is Edinburgh?', 'Edinburgh', 'britain', 55.95, -3.19),
    pin(1, 'Where is Rome?', 'Rome', 'europe', 41.89, 12.48),
    pin(1, 'Where is New York?', 'New York', 'namerica', 40.71, -74.01),
    pin(1, 'Where is Sydney?', 'Sydney', 'oceania', -33.87, 151.21),
    pin(2, 'Where is Cardiff?', 'Cardiff', 'britain', 51.48, -3.18),
    pin(2, 'Where is Cape Town?', 'Cape Town', 'africa', -33.92, 18.42),
    pin(2, 'Where is Tokyo?', 'Tokyo', 'asia', 35.69, 139.69),
    pin(2, 'Where is Rio de Janeiro?', 'Rio de Janeiro', 'samerica', -22.91, -43.18),
    pin(2, 'Where is Reykjavik?', 'Reykjavik', 'europe', 64.14, -21.9),
    pin(3, 'Where is Prague?', 'Prague', 'europe', 50.09, 14.42),
    pin(3, 'Where is Nairobi?', 'Nairobi', 'africa', -1.28, 36.82),
    pin(3, 'Where is Mumbai?', 'Mumbai', 'asia', 19.07, 72.88),
  ],
  history: [
    pin(1, 'Where was the Battle of Hastings?', 'Battle, Sussex', 'britain', 50.91, 0.49),
    pin(1, 'Where are the Pyramids of Giza?', 'Giza, Egypt', 'africa', 29.98, 31.13),
    pin(1, 'Where is the Taj Mahal?', 'Agra, India', 'asia', 27.17, 78.04),
    pin(2, 'Where is Stonehenge?', 'Salisbury Plain', 'britain', 51.18, -1.83),
    pin(2, 'Where was the Titanic built?', 'Belfast', 'britain', 54.6, -5.91),
    pin(2, 'Where was Pompeii?', 'Pompeii', 'europe', 40.75, 14.49),
    pin(2, 'Where was JFK shot?', 'Dallas', 'namerica', 32.78, -96.81),
    pin(2, 'Where is Machu Picchu?', 'Machu Picchu', 'samerica', -13.16, -72.55),
    pin(2, 'Where did the first atomic bomb fall in war?', 'Hiroshima', 'asia', 34.39, 132.45),
    pin(3, 'Where did Cook land in Australia in 1770?', 'Botany Bay', 'oceania', -34.0, 151.2),
    pin(3, 'Where was the Battle of Waterloo?', 'Waterloo', 'europe', 50.68, 4.41),
    pin(3, 'Where was Omaha Beach on D-Day?', 'Normandy', 'europe', 49.37, -0.88),
  ],
  screen: [
    pin(1, 'Where is Peaky Blinders set?', 'Birmingham', 'britain', 52.48, -1.9),
    pin(1, 'Where is Coronation Street filmed?', 'Salford', 'britain', 53.48, -2.28),
    pin(2, "Where does Gavin's Stacey come from?", 'Barry', 'britain', 51.4, -3.28),
    pin(2, 'Where does Rocky run up the steps?', 'Philadelphia', 'namerica', 39.95, -75.17),
    pin(2, 'Where is The Sound of Music set?', 'Salzburg', 'europe', 47.8, 13.05),
    pin(2, 'Where is the film set of Hobbiton?', 'Matamata, NZ', 'oceania', -37.86, 175.68),
    pin(2, "Where is Aunt Lucy's Home for Retired Bears?", 'Lima, Peru', 'samerica', -12.05, -77.04),
    pin(2, 'Where is Breaking Bad set?', 'Albuquerque', 'namerica', 35.08, -106.65),
    pin(3, 'Where is the Hogwarts train viaduct?', 'Glenfinnan', 'britain', 56.88, -5.43),
    pin(3, "Where was King's Landing mostly filmed?", 'Dubrovnik', 'europe', 42.64, 18.11),
    pin(3, "Where is Rick's Cafe, with Bogart in it?", 'Casablanca', 'africa', 33.57, -7.59),
    pin(3, 'Which island did Mamma Mia film its wedding on?', 'Skopelos', 'europe', 39.12, 23.73),
  ],
  animals: [
    pin(1, 'Where do wild lemurs live?', 'Madagascar', 'africa', -19, 46.7, 550),
    pin(1, 'Where do wild kiwi live?', 'New Zealand', 'oceania', -41, 173.5, 650),
    pin(1, 'Where does the Loch Ness Monster live?', 'Loch Ness', 'britain', 57.3, -4.45),
    pin(2, 'Where do wild giant pandas live?', 'Central China', 'asia', 31.5, 104, 400),
    pin(2, 'Where do Tasmanian devils live?', 'Tasmania', 'oceania', -42.1, 146.6, 160),
    pin(2, 'Where do Galapagos tortoises live?', 'Galapagos', 'samerica', -0.6, -90.6, 100),
    pin(2, 'Where do wild monkeys live in Europe?', 'Gibraltar', 'europe', 36.13, -5.35),
    pin(2, 'Where are the Everglades, full of alligators?', 'Florida', 'namerica', 25.6, -80.9, 60),
    pin(3, 'Where do Komodo dragons live?', 'Komodo', 'asia', -8.6, 119.6, 80),
    pin(3, 'Where is Skomer, famous for puffins?', 'Pembrokeshire', 'britain', 51.74, -5.3),
    pin(3, 'Where is Boulders Beach, with its penguins?', 'Near Cape Town', 'africa', -34.2, 18.45),
    pin(3, 'Where do most monarch butterflies winter?', 'Central Mexico', 'namerica', 19.6, -100.3, 80),
  ],
};
