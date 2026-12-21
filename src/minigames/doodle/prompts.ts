// What people are asked to draw: a character everyone knows, plus one silly twist. Every section has
// its own hint, so nobody gets a dull bit.
//
// A prompt has to work as one figure standing up, cut into head, body and legs (docs/drawing.md):
//   - no vehicles, riding, lying down, sitting or swimming: a scene does not cut into those sections;
//   - the twist shows in what the figure wears, holds or has happened to it, in the head, the body AND
//     the legs. Most pictures have no floor, so the joke may not depend on it.
//
// Limits (test/minigames/doodle.test.ts): the short name is at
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
  p('VAMPIRE', 'A vampire ready for bed', 'Fangs and a sleepy nightcap', 'Cape and a teddy', 'Stripy pyjamas, bat slippers', 'A rug and a hot drink'),
  p('PENGUIN', 'A penguin late for work', 'Beak, messy hair, panic', 'Flippers, tie and briefcase', 'Tiny feet, odd socks', 'Ice and spilled coffee'),
  p('SNOWMAN', 'A snowman on a hot day', 'Droopy carrot nose', 'Dripping, with a fan', 'Mostly melted', 'A very big puddle'),
  p('KNIGHT', 'A knight in the shower', 'Helmet and a shower cap', 'Armour, sponge and soap', 'Metal legs, lots of bubbles', 'A plughole and a duck'),
  p('OCTOPUS', 'An octopus in a smart suit', 'Big head and a top hat', 'Far too many sleeves', 'Eight legs, eight shoes', 'Red carpet and ink'),
  p('CHEF', 'A chef after a food fight', 'Tall hat, spaghetti hair', 'Apron covered in pie', 'Custard down both legs', 'Squashed food everywhere'),
  p('ASTRONAUT', 'An astronaut doing the gardening', 'Space helmet with a flower', 'Space suit and a rake', 'Moon boots, muddy knees', 'Moon rocks and carrots'),
  p('WIZARD', 'A wizard on a skateboard', 'Pointy hat, long beard', 'Robe and a magic wand', 'Bare knees, standing on it', 'A ramp with sparks'),
  p('GIRAFFE', 'A giraffe with a sore neck', 'Horns and a sad face', 'A long neck, lots of scarf', 'Long spotty legs, slippers', 'Grass and medicine'),
  p('KING', 'A king in his underpants', 'Crown and a red face', 'Royal robe, belly out', 'Spotty pants, hairy legs', 'Dropped trousers'),
  p('DINOSAUR', 'A dinosaur getting married', 'Sharp teeth and a veil', 'Tiny arms with flowers', 'Frilly dress, clawed feet', 'Cake and confetti'),
  p('MERMAID', 'A mermaid going jogging', 'Wet hair and a sweatband', 'Shells and a water bottle', 'A tail in running shorts', 'A puddle and seaweed'),
  p('SUPERHERO', 'A superhero doing laundry', 'Mask with a sock on it', 'Cape and a full basket', 'Pants outside the tights', 'A washing machine flood'),
  p('COW', 'A cow in the army', 'Horns through a helmet', 'Medals on a spotty chest', 'Hooves in big army boots', 'Mud and a milk bottle'),
  p('ALIEN', 'An alien on a first date', 'Three eyes and a bow tie', 'Four arms with roses', 'Tentacles in smart shoes', 'Petals and a parked UFO'),
  p('CLOWN', 'A clown at a job interview', 'Red nose, serious face', 'Suit and a squirty flower', 'Smart trousers, huge shoes', 'An office and a banana'),
  p('SHARK', 'A shark dressed as a granny', 'Big teeth and grey curls', 'Fins, shawl and a handbag', 'A tail under a flowery skirt', 'A rug and a ball of wool'),
  p('CAVEMAN', 'A caveman taking a selfie', 'Wild hair, best smile', 'Animal fur and a phone', 'Hairy legs, posing', 'Bones and a campfire'),
  p('BALLERINA', 'A ballerina in a mud fight', 'Neat bun, muddy face', 'Tutu and a mud ball', 'Tights and wellies', 'Splats and a pig'),
  p('ZOMBIE', 'A zombie at the disco', 'One eye out, big hair', 'Shiny shirt, arms out', 'Flares and a loose foot', 'A flashing dance floor'),
  p('BEAR', 'A bear stealing a picnic', 'Jam all over the face', 'Arms full of sandwiches', 'Sneaky tiptoe legs', 'A blanket and some ants'),
  p('VIKING', 'A viking stuck in the rain', 'Horned helmet, soggy beard', 'Shield and a tiny brolly', 'Fur boots, soaking wet', 'Puddles and a duck'),
  p('NINJA', 'A ninja who needs a wee', 'Masked, desperate eyes', 'Black suit, crossed arms', 'Legs crossed very tight', 'A sign to the toilet'),
  p('FLAMINGO', 'A flamingo in high heels', 'Curvy beak and lipstick', 'Pink feathers, handbag', 'One leg up, one heel on', 'A catwalk and cameras'),
  p('BABY', 'A baby who is the boss', 'One curl and a dummy', 'Suit, tie and a rattle', 'A nappy and smart socks', 'Office carpet and toys'),
  p('MUMMY', 'A mummy coming undone', 'Bandages over one eye', 'Arms out, unwrapping', 'Bony bare knees', 'A big tangle and sand'),
  p('ELEPHANT', 'An elephant on roller skates', 'Trunk, tusks and a helmet', 'Big belly, arms wobbling', 'Knee pads and skates', 'Skid marks and cracks'),
  p('COWBOY', 'A cowboy at the swimming pool', 'Big hat and goggles', 'Waistcoat and armbands', 'Swim shorts, cowboy boots', 'Wet tiles and a duck'),
  p('SCIENTIST', 'A scientist after an explosion', 'Smoking hair, goggles', 'Burnt coat, green potion', 'Glowing, ripped trousers', 'Broken glass and slime'),
  p('FROG', 'A frog in a posh hotel', 'Top hat and long tongue', 'Bath robe and a drink', 'Bendy legs, fluffy slippers', 'A red carpet with flies'),
  p('SANTA', 'Santa at the summer gym', 'Sweaty beard, headband', 'Red vest, big belly', 'Tiny shorts, black boots', 'Weights and a mince pie'),
  p('UNICORN', 'A unicorn with a bad haircut', 'Wonky fringe, sad horn', 'Cape covered in cut hair', 'Hooves and a shaved tail', 'Rainbow hair and scissors'),
  p('FARMER', 'A farmer dressed as a chicken', 'Straw hat and a beak', 'Dungarees and wings', 'Skinny legs, chicken feet', 'Eggs and a confused hen'),
  p('SKELETON', 'A skeleton on a cold day', 'Skull in a woolly hat', 'Ribs, scarf and mittens', 'Shaky bones, thick socks', 'Snow and a hot drink'),
  p('POLICE DOG', 'A police dog eating evidence', 'Police hat, full mouth', 'Badge and stolen sausages', 'Paws and a waggy tail', 'Crumbs and police tape'),
  p('MONKEY', 'A monkey working as a waiter', 'Big ears and a bow tie', 'A tray of bananas', 'Hairy legs, shiny shoes', 'Broken plates and peel'),
  p('TEACHER', 'A teacher covered in glue', 'Glasses and stuck paper', 'Cardigan full of pens', 'Knees stuck together', 'A glue pool and homework'),
];
