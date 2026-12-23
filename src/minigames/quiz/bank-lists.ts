// Bagsy's lists. Every item is a right answer; its number decides how good. `order: 'high'` puts the largest
// number first, 'low' the smallest. Fourteen items each, so twelve players always have a choice; a small room
// sees some of them. Numbers with clear gaps, never ties, and nothing that changes from month to month
// (`asOf` where a figure has a date). An item fits 16 characters, no word over 13; `label` is what the
// reveal shows when `unit` would not read well.
import type { Theme } from './themes';

export type Item = readonly [name: string, value: number, label?: string];
export interface RankedList {
  prompt: string; // "Bagsy the...", at most two lines of 14 on the phone
  order: 'high' | 'low';
  unit?: string;  // after the number; a year has none
  asOf?: string;
  items: readonly Item[];
}

export const LISTS: Readonly<Record<Theme, readonly RankedList[]>> = {
  geography: [
    { prompt: 'The largest country', order: 'high', unit: 'k sq km', items: [['Russia', 17098], ['Canada', 9985], ['Brazil', 8516], ['Australia', 7692], ['India', 3287], ['Argentina', 2780], ['Kazakhstan', 2725], ['Algeria', 2382], ['Saudi Arabia', 2150], ['Mexico', 1964], ['Indonesia', 1905], ['Libya', 1760], ['Iran', 1648], ['Peru', 1285]] },
    { prompt: 'The highest mountain', order: 'high', unit: ' m', items: [['Everest', 8849], ['K2', 8611], ['Aconcagua', 6961], ['Denali', 6190], ['Kilimanjaro', 5895], ['Elbrus', 5642], ['Mont Blanc', 4807], ['Matterhorn', 4478], ['Mount Fuji', 3776], ['Mount Cook', 3724], ['Zugspitze', 2962], ['Mount Olympus', 2918], ['Ben Nevis', 1345], ['Snowdon', 1085]] },
    { prompt: 'Furthest north capital', order: 'high', unit: ' N', items: [['Reykjavik', 64.1], ['Helsinki', 60.2], ['Oslo', 59.9], ['Tallinn', 59.4], ['Stockholm', 59.3], ['Riga', 56.9], ['Moscow', 55.8], ['Copenhagen', 55.7], ['Dublin', 53.3], ['Berlin', 52.5], ['Warsaw', 52.2], ['London', 51.5], ['Paris', 48.9], ['Rome', 41.9]] },
    { prompt: 'The furthest from London', order: 'high', unit: ' km', items: [['Sydney', 16990], ['Buenos Aires', 11130], ['Singapore', 10850], ['Tokyo', 9560], ['Los Angeles', 8760], ['Mumbai', 7190], ['New York', 5570], ['Dubai', 5480], ['Moscow', 2500], ['Athens', 2390], ['Rome', 1430], ['Madrid', 1260], ['Berlin', 930], ['Paris', 340]] },
    { prompt: 'The longest river', order: 'high', unit: ' km', items: [['Nile', 6650], ['Yangtze', 6300], ['Congo', 4700], ['Niger', 4180], ['Volga', 3530], ['Danube', 2850], ['Zambezi', 2574], ['Colorado', 2330], ['Rhine', 1230], ['Loire', 1006], ['Seine', 777], ['Severn', 354], ['Thames', 346], ['Tweed', 156]] },
    { prompt: 'Most people in a country', order: 'high', unit: 'm', asOf: '2024', items: [['India', 1451], ['China', 1419], ['USA', 345], ['Indonesia', 283], ['Pakistan', 251], ['Nigeria', 233], ['Brazil', 212], ['Bangladesh', 174], ['Russia', 145], ['Mexico', 131], ['Japan', 124], ['Germany', 85], ['UK', 69], ['Australia', 27]] },
    { prompt: 'The largest island', order: 'high', unit: 'k sq km', items: [['Greenland', 2166], ['New Guinea', 786], ['Borneo', 743], ['Madagascar', 587], ['Sumatra', 443], ['Honshu', 228], ['Great Britain', 209], ['Java', 129], ['Iceland', 103], ['Ireland', 84], ['Sri Lanka', 66], ['Sicily', 26], ['Jamaica', 11], ['Crete', 8]] },
    { prompt: 'Tallest landmark', order: 'high', unit: ' m', items: [['Burj Khalifa', 828], ['Shanghai Tower', 632], ['One World Trade', 541], ['Taipei 101', 508], ['Petronas Towers', 452], ['Empire State', 381], ['Eiffel Tower', 330], ['The Shard', 310], ['The Gherkin', 180], ['Blackpool Tower', 158], ['Great Pyramid', 138], ['Big Ben', 96], ['Liberty statue', 93], ['Tower of Pisa', 57]] },
  ],
  history: [
    { prompt: 'Longest on the throne', order: 'high', unit: ' years', items: [['Elizabeth II', 70], ['Victoria', 63], ['George III', 59], ['Henry III', 56], ['Edward III', 50], ['Elizabeth I', 44], ['Henry VIII', 37], ['George V', 25], ['Henry VII', 23], ['George VI', 15], ['Queen Anne', 12], ['Edward VII', 9], ['William IV', 6], ['Mary I', 5]] },
    { prompt: 'Which was built first?', order: 'low', items: [['Great Pyramid', -2560, '2560 BC'], ['Parthenon', -432, '432 BC'], ['Colosseum', 80, 'AD 80'], ['Hagia Sophia', 537], ['Tower of London', 1078], ['Machu Picchu', 1450], ['Taj Mahal', 1653], ['Big Ben', 1859], ['Eiffel Tower', 1889], ['Tower Bridge', 1894], ['Empire State', 1931], ['Sydney Opera', 1973], ['London Eye', 2000], ['The Shard', 2012]] },
    { prompt: 'The earliest invention', order: 'low', items: [['Printing press', 1440], ['Telescope', 1608], ['Steam engine', 1712], ['Hot air balloon', 1783], ['Vaccine', 1796], ['Dynamite', 1867], ['Telephone', 1876], ['Motor car', 1886], ['Aeroplane', 1903], ['Television', 1926], ['Microwave oven', 1945], ['World Wide Web', 1989], ['Text message', 1992], ['iPhone', 2007]] },
    { prompt: 'Which happened first?', order: 'low', items: [['Hastings', 1066], ['Magna Carta', 1215], ['Black Death', 1348], ['Columbus sails', 1492], ['Spanish Armada', 1588], ['Gunpowder Plot', 1605], ['Great Fire', 1666], ['US independence', 1776], ['Bastille stormed', 1789], ['Waterloo', 1815], ['Titanic sinks', 1912], ['D-Day', 1944], ['Moon landing', 1969], ['Berlin Wall down', 1989]] },
    { prompt: 'Who was UK PM first?', order: 'low', items: [['Walpole', 1721], ['Pitt the Younger', 1783], ['Wellington', 1828], ['Disraeli', 1868], ['Lloyd George', 1916], ['Churchill', 1940], ['Attlee', 1945], ['Harold Wilson', 1964], ['Thatcher', 1979], ['John Major', 1990], ['Tony Blair', 1997], ['Gordon Brown', 2007], ['David Cameron', 2010], ['Theresa May', 2016]] },
    { prompt: 'Who was born first?', order: 'low', items: [['Julius Caesar', -100, '100 BC'], ['Cleopatra', -69, '69 BC'], ['Joan of Arc', 1412], ['Henry VIII', 1491], ['Shakespeare', 1564], ['Isaac Newton', 1642], ['Mozart', 1756], ['Napoleon', 1769], ['Jane Austen', 1775], ['Queen Victoria', 1819], ['Churchill', 1874], ['Einstein', 1879], ['Elvis Presley', 1935], ['Princess Diana', 1961]] },
    { prompt: 'The oldest company', order: 'low', items: [['Guinness', 1759], ['Cadbury', 1824], ['Heinz', 1869], ['Nintendo', 1889], ['Ford', 1903], ['Tesco', 1919], ['Disney', 1923], ['Lego', 1932], ['IKEA', 1943], ['Microsoft', 1975], ['Apple', 1976], ['Amazon', 1994], ['Google', 1998], ['Facebook', 2004]] },
    { prompt: 'Which was on sale first?', order: 'low', items: [['Teddy bear', 1902], ['Monopoly', 1935], ['Slinky', 1945], ['Cluedo', 1949], ['Barbie', 1959], ['Action Man', 1966], ['Walkman', 1979], ['Game Boy', 1989], ['PlayStation', 1994], ['Tamagotchi', 1996], ['Furby', 1998], ['Xbox', 2001], ['Nintendo Wii', 2006], ['iPad', 2010]] },
  ],
  screen: [
    { prompt: 'The oldest film', order: 'low', items: [['Snow White', 1937], ['Wizard of Oz', 1939], ['Psycho', 1960], ['Mary Poppins', 1964], ['Jaws', 1975], ['Star Wars', 1977], ['E.T.', 1982], ['Back to Future', 1985], ['Home Alone', 1990], ['Jurassic Park', 1993], ['Toy Story', 1995], ['Titanic', 1997], ['Shrek', 2001], ['Frozen', 2013]] },
    { prompt: 'Which was on TV first?', order: 'low', items: [['Blue Peter', 1958], ['Corrie', 1960], ['Doctor Who', 1963], ['Top of the Pops', 1964], ["Dad's Army", 1968], ['Fawlty Towers', 1975], ['Only Fools', 1981], ['EastEnders', 1985], ['The Simpsons', 1989], ['Friends', 1994], ['Teletubbies', 1997], ['UK Big Brother', 2000], ['Strictly', 2004], ['Bake Off', 2010]] },
    { prompt: 'The longest film', order: 'high', unit: ' min', items: [['Return of King', 201], ['Titanic', 195], ['Endgame', 181], ['Avatar', 162], ['Casino Royale', 144], ['Mary Poppins', 139], ['Black Panther', 134], ['Jurassic Park', 127], ['Star Wars', 121], ['E.T.', 115], ['Frozen', 102], ['Shrek', 90], ['Toy Story', 81], ['Dumbo', 64]] },
    { prompt: 'Oldest Bond film', order: 'low', items: [['Dr. No', 1962], ['Goldfinger', 1964], ['Thunderball', 1965], ['Live and Let Die', 1973], ['Moonraker', 1979], ['Octopussy', 1983], ['A View to a Kill', 1985], ['Licence to Kill', 1989], ['GoldenEye', 1995], ['Die Another Day', 2002], ['Casino Royale', 2006], ['Skyfall', 2012], ['Spectre', 2015], ['No Time to Die', 2021]] },
    { prompt: 'Oldest Pixar film', order: 'low', items: [['Toy Story', 1995], ["A Bug's Life", 1998], ['Monsters, Inc.', 2001], ['Finding Nemo', 2003], ['The Incredibles', 2004], ['Cars', 2006], ['Ratatouille', 2007], ['Wall-E', 2008], ['Up', 2009], ['Brave', 2012], ['Inside Out', 2015], ['Coco', 2017], ['Soul', 2020], ['Elemental', 2023]] },
    { prompt: 'Oldest Disney cartoon', order: 'low', items: [['Snow White', 1937], ['Pinocchio', 1940], ['Dumbo', 1941], ['Bambi', 1942], ['Cinderella', 1950], ['Peter Pan', 1953], ['Sleeping Beauty', 1959], ['Jungle Book', 1967], ['Robin Hood', 1973], ['Little Mermaid', 1989], ['Aladdin', 1992], ['The Lion King', 1994], ['Moana', 2016], ['Encanto', 2021]] },
    { prompt: 'Which star was born first?', order: 'low', items: [['Michael Caine', 1933], ['Judi Dench', 1934], ['Harrison Ford', 1942], ['Helen Mirren', 1945], ['Tom Hanks', 1956], ['Tom Cruise', 1962], ['Brad Pitt', 1963], ['Daniel Craig', 1968], ['Leo DiCaprio', 1974], ['Kate Winslet', 1975], ['Keira Knightley', 1985], ['Daniel Radcliffe', 1989], ['Emma Watson', 1990], ['Tom Holland', 1996]] },
    { prompt: 'Most money at the box office', order: 'high', unit: 'm USD', asOf: '2024', items: [['Avatar', 2923], ['Titanic', 2264], ['Force Awakens', 2071], ['Jurassic World', 1671], ['Top Gun Maverick', 1496], ['Barbie', 1447], ['Black Panther', 1349], ['Frozen', 1284], ['Skyfall', 1108], ['Shrek 2', 933], ['E.T.', 797], ['Home Alone', 477], ['Grease', 396], ['Paddington 2', 228]] },
  ],
  animals: [
    { prompt: 'The heaviest animal', order: 'high', unit: ' kg', items: [['Blue whale', 140000, '140 tonnes'], ['Elephant', 6000, '6 tonnes'], ['White rhino', 2200], ['Giraffe', 1200], ['Polar bear', 450], ['Lion', 190], ['Gorilla', 160], ['Giant panda', 110], ['Human', 62], ['Wolf', 40], ['Badger', 11], ['Pet cat', 4], ['Hedgehog', 0.8, '800 g'], ['House mouse', 0.02, '20 g']] },
    { prompt: 'The fastest animal', order: 'high', unit: ' mph', items: [['Peregrine falcon', 200, '200 mph dive'], ['Cheetah', 70], ['Pronghorn', 55], ['Lion', 50], ['Racehorse', 44], ['Zebra', 40], ['Grizzly bear', 35], ['Pet cat', 30], ['Usain Bolt', 27.8], ['Elephant', 15], ['Pig', 11], ['House mouse', 8], ['Giant tortoise', 0.2], ['Garden snail', 0.03]] },
    { prompt: 'Longest pregnancy', order: 'high', unit: ' days', items: [['Elephant', 645], ['Giraffe', 450], ['Camel', 400], ['Donkey', 365], ['Horse', 340], ['Human', 280], ['Gorilla', 257], ['Hippo', 240], ['Sheep', 147], ['Pig', 114], ['Cat', 65], ['Fox', 52], ['Rabbit', 31], ['Hamster', 16]] },
    { prompt: 'The longest life', order: 'high', unit: ' years', items: [['Greenland shark', 270], ['Bowhead whale', 200], ['Giant tortoise', 120], ['Elephant', 65], ['Gorilla', 40], ['Horse', 27], ['Pet cat', 15], ['Sheep', 11], ['Rabbit', 9], ['Guinea pig', 6], ['Hamster', 2], ['Worker bee', 0.12, '6 weeks'], ['House fly', 0.08, '4 weeks'], ['Adult mayfly', 0.003, '1 day']] },
    { prompt: 'The longest animal', order: 'high', unit: ' m', items: [['Blue whale', 30], ['Sperm whale', 16], ['Giant squid', 12], ['Orca', 8], ['Python', 6], ['King cobra', 4], ['Komodo dragon', 2.6], ['Electric eel', 2], ['Grass snake', 0.9, '90 cm'], ['Adder', 0.6, '60 cm'], ['Slow worm', 0.4, '40 cm'], ['Hedgehog', 0.25, '25 cm'], ['Smooth newt', 0.1, '10 cm'], ['Ladybird', 0.007, '7 mm']] },
    { prompt: 'Widest wingspan', order: 'high', unit: ' cm', items: [['Albatross', 330], ['Andean condor', 300], ['Griffon vulture', 260], ['Mute swan', 220], ['Grey heron', 185], ['Osprey', 155], ['Buzzard', 120], ['Barn owl', 89], ['Wood pigeon', 77], ['Magpie', 56], ['Swift', 45], ['Blackbird', 36], ['Robin', 21], ['Wren', 15]] },
    { prompt: 'The most teeth', order: 'high', items: [['Garden snail', 14000], ['Great white', 300], ['Dolphin', 100], ['Crocodile', 66], ['Opossum', 50], ['Pig', 44], ['Dog', 42], ['Badger', 38], ['Human', 32], ['Cat', 30], ['Rabbit', 28], ['Grey squirrel', 22], ['Mouse', 16], ['Chicken', 0, 'none']] },
    { prompt: 'The heaviest egg', order: 'high', unit: ' g', items: [['Ostrich', 1400], ['Emu', 600], ['Kiwi', 435], ['Mute swan', 340], ['Goose', 150], ['Turkey', 85], ['Chicken', 58], ['Pheasant', 32], ['Wood pigeon', 19], ['Quail', 11], ['Blackbird', 7], ['House sparrow', 2.9], ['Robin', 2.4], ['Wren', 1.3]] },
  ],
};

const digits = (v: number): string => (Number.isInteger(v) ? String(v).replace(/\B(?=(\d{3})+$)/g, ',') : String(v));

// What the reveal shows for an item: "17.1m sq km", "1.45bn", "8,849 m", "1066".
export function itemLabel(list: RankedList, [, value, label]: Item): string {
  if (label) return label;
  const unit = list.unit ?? '';
  if (value >= 1000 && unit.startsWith('k ')) return `${(value / 1000).toFixed(1)}m${unit.slice(1)}`;
  if (value >= 1000 && (unit === 'm' || unit.startsWith('m '))) return `${(value / 1000).toFixed(2)}bn${unit.slice(1)}`;
  const year = !unit && list.order === 'low';
  return (year ? String(value) : digits(value)) + unit;
}
