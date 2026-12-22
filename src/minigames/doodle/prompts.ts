// What people are asked to draw, with a fingertip, in 25 seconds: a character you would know from its
// outline, plus one big silly thing. How to write one (docs/drawing.md):
//   - one figure standing up, cut into head, body and legs: no scenes, vehicles or sitting;
//   - a hint (behind the ? button) names one or two things a child could draw as simple shapes: a hat, a hook, a heart. No
//     moods, actions, materials or small detail;
//   - the joke is in the head, body or legs, as most pictures have no floor.
//
// Limits (test/minigames/doodle.test.ts): the short name is at most 12 characters, the prompt wraps to
// 2 lines of 14 on a phone, and so does a hint.

export interface Prompt {
  short: string;
  text: string;
  hints: readonly [head: string, body: string, legs: string, floor: string]; // the floor only in four-section pictures
}

const p = (short: string, text: string, ...hints: [string, string, string, string]): Prompt => ({ short, text, hints });

export const PROMPTS: readonly Prompt[] = [
  p('SNOWMAN', 'A snowman in a bikini', 'Carrot nose', 'Bikini top, stick arms', 'Big snowball in a bikini', 'A puddle'),
  p('PIRATE', 'A pirate in a tutu', 'Eye patch and a hat', 'A big hook hand', 'Tutu and a peg leg', 'A treasure chest'),
  p('ROBOT', 'A robot in love', 'Square head, heart eyes', 'Square body, big heart', 'Square legs', 'Flowers'),
  p('VAMPIRE', 'A vampire in a nappy', 'Two big fangs', 'A cape', 'A nappy', 'A bat'),
  p('PENGUIN', 'A penguin in wellies', 'A big beak', 'Wings, round tummy', 'Big wellies', 'A puddle'),
  p('OCTOPUS', 'An octopus in a top hat', 'Top hat, big eyes', 'Wiggly arms', 'More wiggly arms', 'A fish'),
  p('ASTRONAUT', 'An astronaut with a balloon', 'A round helmet', 'A hand with a balloon', 'Big moon boots', 'Moon craters'),
  p('WIZARD', 'A wizard on a skateboard', 'Pointy hat, long beard', 'A magic wand', 'Legs on a skateboard', 'A ramp'),
  p('GIRAFFE', 'A giraffe in a bow tie', 'Two little horns', 'Long neck, bow tie', 'Spotty legs', 'Grass'),
  p('KING', 'A king in his pants', 'A big crown', 'A round belly', 'Spotty pants', 'A red carpet'),
  p('DINOSAUR', 'A dinosaur in a party hat', 'Party hat, sharp teeth', 'Tiny arms', 'Big feet and a tail', 'A birthday cake'),
  p('MERMAID', 'A mermaid with a moustache', 'Long hair, moustache', 'Two shells', 'A fish tail', 'Waves'),
  p('SUPERHERO', 'A superhero with a belly', 'A mask', 'Cape and a big belly', 'Pants over tights', 'Clouds'),
  p('COW', 'A cow in high heels', 'Horns and a big nose', 'Black spots', 'High heels', 'Grass'),
  p('ALIEN', 'An alien in a jumper', 'Three eyes', 'Stripy jumper, four arms', 'Wiggly legs', 'A flying saucer'),
  p('CLOWN', 'A clown with giant shoes', 'Red nose, curly hair', 'Big round buttons', 'Giant shoes', 'A banana skin'),
  p('SHARK', 'A shark in a dress', 'Lots of teeth', 'Fins and a necklace', 'A skirt and a tail', 'Waves'),
  p('ZOMBIE', 'A zombie with a flower', 'One eye, messy hair', 'A hand with a flower', 'Ripped trousers', 'A gravestone'),
  p('BEAR', 'A bear with an ice cream', 'Round ears', 'A giant ice cream', 'Big furry feet', 'A tree'),
  p('VIKING', 'A viking in slippers', 'Horns and a beard', 'A round shield', 'Big fluffy slippers', 'A boat'),
  p('NINJA', 'A ninja with a cake', 'A mask, angry eyes', 'A big cake', 'Legs doing a kick', 'Stars'),
  p('FLAMINGO', 'A flamingo in a hat', 'A hat, curvy beak', 'Pink wings', 'Standing on one leg', 'Water'),
  p('BABY', 'A baby with big muscles', 'One curl of hair', 'Huge arms', 'A nappy', 'Toy blocks'),
  p('MUMMY', 'A mummy in sunglasses', 'Sunglasses, bandages', 'Bandages, arms out', 'More bandages', 'Pyramids'),
  p('ELEPHANT', 'An elephant in a skirt', 'Long trunk, big ears', 'A round belly', 'A little skirt', 'A mouse'),
  p('COWBOY', 'A cowboy with a guitar', 'A cowboy hat', 'A guitar', 'Cowboy boots', 'A cactus'),
  p('FROG', 'A frog in a crown', 'Crown and huge eyes', 'A spotty tummy', 'Long bendy legs', 'A lily pad'),
  p('SANTA', 'Santa in shorts', 'Santa hat, big beard', 'Big belly and a belt', 'Shorts and boots', 'Presents'),
  p('UNICORN', 'A unicorn with a hairy chest', 'One horn, wild hair', 'A very hairy chest', 'Hooves and a tail', 'A rainbow'),
  p('SKELETON', 'A skeleton in a bow tie', 'A skull', 'Bow tie and ribs', 'Bony legs', 'A dog'),
  p('CHICKEN', 'A chicken in trousers', 'Beak and a red comb', 'Two wings', 'Baggy trousers', 'A big egg'),
  p('MONKEY', 'A monkey with bananas', 'Big round ears', 'A banana in each hand', 'A long curly tail', 'Banana skins'),
  p('PRINCESS', 'A princess with a beard', 'Crown and a beard', 'Puffy sleeves', 'A huge skirt', 'A castle'),
  p('GRANDMA', 'A grandma in a cape', 'Glasses and a hair bun', 'A superhero cape', 'Big fluffy slippers', 'A cat'),
  p('PINEAPPLE', 'A pineapple with legs', 'Spiky leaves', 'Criss-cross skin', 'Hairy legs', 'Sand'),
  p('CAT', 'A cat in a tie', 'Ears and whiskers', 'A big tie', 'Paws and a tail', 'A mouse'),
  p('RABBIT', 'A rabbit in boxing gloves', 'Long ears, two teeth', 'Boxing gloves', 'Big flat feet', 'Carrots'),
  p('WITCH', 'A witch on roller skates', 'Pointy hat, big nose', 'A hand with a broom', 'Roller skates', 'A cauldron'),
  p('CHEF', 'A chef with a giant fish', 'Tall hat, moustache', 'A giant fish', 'Stripy trousers', 'A frying pan'),
  p('LION', 'A lion with a handbag', 'A big shaggy mane', 'A paw with a handbag', 'Paws and a tail', 'Grass'),
];
