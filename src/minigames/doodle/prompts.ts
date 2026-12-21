// What people are asked to draw: a character everyone knows, plus one silly twist. Every section has
// its own hint, so nobody gets a dull bit. Limits (test/minigames/doodle.test.ts): the short name is at
// most 12 characters, the prompt wraps to 3 lines of 14 on a phone, a hint is at most 28.

export interface Prompt {
  short: string;
  text: string;
  hints: readonly [head: string, body: string, legs: string, floor: string]; // the floor only in four-section pictures
}

const p = (short: string, text: string, ...hints: [string, string, string, string]): Prompt => ({ short, text, hints });

export const PROMPTS: readonly Prompt[] = [
  p('PIRATE', 'A pirate doing ballet', 'Eye patch and a big hat', 'Hook hand and a tutu', 'Tiptoes, or a peg leg', 'A stage with treasure'),
  p('ROBOT', 'A robot on a beach holiday', 'Antenna and sunglasses', 'Buttons and a rubber ring', 'Metal legs in flip-flops', 'Sand and a sandcastle'),
  p('GRANDMA', 'A grandma lifting weights', 'Curly hair, trying hard', 'Huge arms and a barbell', 'Wobbly knees and slippers', 'A gym mat and a cat'),
  p('VAMPIRE', 'A vampire at the dentist', 'Fangs, mouth wide open', 'Cape and a dentist bib', 'Shaking legs', 'A tiled floor and a bat'),
  p('PENGUIN', 'A penguin late for work', 'Beak, tie flying, panic', 'Flippers and a briefcase', 'Tiny feet running', 'Ice and spilled coffee'),
  p('SNOWMAN', 'A snowman on a hot day', 'Droopy carrot nose', 'Dripping, with a fan', 'Mostly melted', 'A very big puddle'),
  p('KNIGHT', 'A knight scared of a mouse', 'Helmet, terrified eyes', 'Armour and a tiny sword', 'Knees knocking together', 'The mouse, very calm'),
  p('OCTOPUS', 'An octopus playing drums', 'Big head and headphones', 'Arms everywhere', 'More arms, more drums', 'A stage and broken sticks'),
  p('CHEF', 'A chef with a runaway pie', 'Tall hat, shocked face', 'Apron and an oven glove', 'Chasing after it', 'The pie, with legs'),
  p('ASTRONAUT', 'An astronaut walking a dog', 'Space helmet', 'Space suit and a lead', 'Moon boots', 'The moon and a space dog'),
  p('WIZARD', 'A wizard on a skateboard', 'Pointy hat, long beard', 'Robe and a magic wand', 'Bare knees and a board', 'A ramp with sparks'),
  p('GIRAFFE', 'A giraffe with a sore neck', 'Horns and a sad face', 'A very long scarf', 'Long spotty legs', 'Grass and medicine'),
  p('KING', 'A king on the toilet', 'Crown and a red face', 'Royal robe, newspaper', 'Trousers round his ankles', 'Bath mat and loo roll'),
  p('DINOSAUR', 'A dinosaur at a wedding', 'Sharp teeth and a veil', 'Tiny arms with flowers', 'Big feet, posh shoes', 'Cake and confetti'),
  p('MERMAID', 'A mermaid riding a bike', 'Wet hair and a helmet', 'Shells and handlebars', 'A tail on the pedals', 'Wheels and a road'),
  p('SUPERHERO', 'A superhero doing laundry', 'Mask with a sock on it', 'Cape and a full basket', 'Pants outside the tights', 'A washing machine flood'),
  p('COW', 'A cow in a yoga class', 'Horns and a headband', 'Hooves up, very calm', 'A leg behind the ear', 'Yoga mat and milk'),
  p('ALIEN', 'An alien on a first date', 'Three eyes and a bow tie', 'Four arms with roses', 'Tentacles in smart shoes', 'Table legs and candles'),
  p('CLOWN', 'A clown at a job interview', 'Red nose, serious face', 'Suit and a squirty flower', 'Smart trousers, huge shoes', 'An office and a banana'),
  p('SHARK', 'A shark learning to swim', 'Teeth and goggles', 'Fins in armbands', 'A tail in tiny trunks', 'The shallow end'),
  p('CAVEMAN', 'A caveman taking a selfie', 'Wild hair, best smile', 'Animal fur and a phone', 'Hairy legs', 'Bones and a campfire'),
  p('BALLERINA', 'A ballerina in a mud fight', 'Neat bun, muddy face', 'Tutu and a mud ball', 'Tights and wellies', 'Splats and a pig'),
  p('ZOMBIE', 'A zombie at the disco', 'One eye out, big hair', 'Shiny shirt, arms out', 'Flares and a loose foot', 'A flashing dance floor'),
  p('BEAR', 'A bear stealing a picnic', 'Jam all over the face', 'Arms full of sandwiches', 'Sneaky tiptoe legs', 'A blanket and some ants'),
  p('VIKING', 'A viking stuck in the rain', 'Horned helmet, soggy beard', 'Shield and a tiny brolly', 'Fur boots, soaking wet', 'Puddles and a duck'),
  p('NINJA', 'A ninja who needs a wee', 'Masked, desperate eyes', 'Black suit, crossed arms', 'Legs crossed very tight', 'A long queue of feet'),
  p('FLAMINGO', 'A flamingo in high heels', 'Curvy beak and lipstick', 'Pink feathers, handbag', 'One leg up, one heel on', 'A catwalk and cameras'),
  p('BABY', 'A baby running a bank', 'One curl and a dummy', 'Suit, tie and a rattle', 'A nappy and smart socks', 'Piles of coins and toys'),
  p('MUMMY', 'A mummy coming undone', 'Bandages over one eye', 'Arms out, unwrapping', 'Bony bare knees', 'A big tangle and sand'),
  p('ELEPHANT', 'An elephant on a tiny scooter', 'Trunk, tusks and a helmet', 'A huge belly', 'Fat legs, one pushing', 'A squashed scooter'),
  p('COWBOY', 'A cowboy riding a chicken', 'Big hat and a moustache', 'Waistcoat and a lasso', 'Chicken wings and boots', 'Chicken feet and eggs'),
  p('SCIENTIST', 'A scientist after a big bang', 'Smoking hair, goggles', 'Burnt coat, green potion', 'Glowing trousers', 'Broken glass and slime'),
  p('FROG', 'A frog in a posh hotel', 'Top hat and long tongue', 'Bath robe and a drink', 'Bendy legs, fluffy slippers', 'A red carpet with flies'),
  p('SANTA', 'Santa at the summer gym', 'Sweaty beard, headband', 'Red vest, big belly', 'Tiny shorts, black boots', 'A treadmill of presents'),
  p('UNICORN', 'A unicorn at the hairdresser', 'Horn full of curlers', 'Salon cape and a magazine', 'Hooves being polished', 'Rainbow hair on the floor'),
  p('FARMER', 'A farmer chased by a goose', 'Straw hat, screaming', 'Dungarees, waving arms', 'Wellies at full speed', 'One very angry goose'),
  p('GHOST', 'A ghost afraid of the dark', 'Sheet and worried eyes', 'Hugging a teddy', 'Floating in pyjamas', 'A night light and shadows'),
  p('POLICE DOG', 'A police dog eating evidence', 'Police hat, full mouth', 'Badge and stolen sausages', 'Paws and a waggy tail', 'Crumbs and police tape'),
  p('MONKEY', 'A monkey flying a plane', 'Goggles and big ears', 'Scarf, banana as controls', 'Hanging on by the feet', 'Clouds and a lost wing'),
  p('TEACHER', 'A teacher covered in glue', 'Glasses and stuck paper', 'Cardigan full of pens', 'Shoes stuck to a chair', 'A glue pool and homework'),
];
