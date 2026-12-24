// The topic cards. One is dealt each round and everyone sees all twelve words; all but the imposter are also
// told which one is secret. Words on a card are close enough that one careful clue fits three or four of
// them, and different enough that each has clues of its own. Keep them known to a nine-year-old, at most
// MAX_WORD letters (they are shown large on the TV), none inside another on the same card, and only
// characters the pixel font has (test/minigames/imposter.test.ts). MINIGAMES.imposter.variants must equal
// the number of cards.

export interface Card { topic: string; words: readonly string[] }

export const CARD_SIZE = 12;
export const MAX_WORD = 8;

const card = (topic: string, words: string): Card => ({ topic, words: words.split(' ') });

export const CARDS: readonly Card[] = [
  // food and drink
  card('Breakfast', 'Toast Cereal Porridge Pancake Waffle Bacon Sausage Egg Yoghurt Muffin Jam Banana'),
  card('Fruit', 'Apple Banana Orange Grape Melon Peach Pear Cherry Lemon Mango Kiwi Plum'),
  card('Vegetables', 'Carrot Potato Onion Pea Sprout Cabbage Leek Pepper Parsnip Broccoli Turnip Beetroot'),
  card('Pizza toppings', 'Cheese Ham Mushroom Onion Pepper Olive Chicken Tomato Bacon Salami Spinach Tuna'),
  card('Puddings', 'Crumble Trifle Jelly Brownie Custard Sundae Pie Sponge Cookie Meringue Tart Flapjack'),
  card('Sweet shop', 'Fudge Toffee Lolly Sherbet Mint Caramel Gum Nougat Truffle Humbug Lollipop Jelly'),
  card('Sunday dinner', 'Chicken Gravy Potato Carrot Stuffing Peas Beef Parsnip Sprout Ham Cabbage Mash'),
  card('Drinks', 'Water Milk Juice Squash Cola Lemonade Tea Coffee Cocoa Smoothie Shake Soup'),
  card('Packed lunch', 'Sandwich Crisps Apple Yoghurt Wrap Cookie Juice Grapes Cheese Raisins Flapjack Carrot'),
  card('Chip shop', 'Chips Cod Sausage Batter Vinegar Salt Peas Gravy Scampi Ketchup Fishcake Haddock'),
  card('Picnic', 'Basket Blanket Sandwich Wasp Flask Grass Crisps Pie Napkin Ant Cake Frisbee'),
  // home
  card('In the kitchen', 'Kettle Toaster Fridge Oven Sink Spoon Pan Freezer Blender Plate Whisk Mug'),
  card('Bathroom', 'Toilet Bath Shower Towel Soap Mirror Shampoo Sponge Plug Sink Flannel Loofah'),
  card('Bedroom', 'Bed Pillow Duvet Lamp Wardrobe Drawer Teddy Curtain Blanket Clock Mirror Slippers'),
  card('Living room', 'Sofa Telly Remote Cushion Carpet Lamp Shelf Rug Window Clock Curtain Armchair'),
  card('In the garden', 'Lawn Shed Hose Spade Flower Fence Pond Gnome Swing Barbecue Bench Mower'),
  card('Toolbox', 'Hammer Saw Drill Nail Screw Spanner Pliers Glue Tape Ladder Ruler Torch'),
  card('Cleaning', 'Mop Broom Hoover Duster Sponge Bucket Bin Spray Brush Cloth Dustpan Soap'),
  // animals
  card('Zoo', 'Lion Tiger Elephant Giraffe Monkey Zebra Penguin Panda Hippo Snake Gorilla Flamingo'),
  card('Farm', 'Cow Pig Sheep Horse Goat Hen Duck Donkey Tractor Farmer Barn Goose'),
  card('Pets', 'Dog Cat Rabbit Hamster Goldfish Parrot Tortoise Gerbil Pony Budgie Lizard Snake'),
  card('Under the sea', 'Shark Whale Dolphin Octopus Crab Starfish Seahorse Turtle Seal Lobster Squid Coral'),
  card('Creepy crawlies', 'Spider Ant Bee Wasp Worm Snail Ladybird Cricket Fly Moth Slug Earwig'),
  card('Birds', 'Robin Owl Eagle Penguin Parrot Swan Duck Pigeon Seagull Peacock Flamingo Chicken'),
  card('In the woods', 'Fox Badger Squirrel Owl Deer Hedgehog Acorn Mushroom Stream Log Rabbit Nettle'),
  card('Dinosaurs', 'Fossil Egg Claw Volcano Tail Horn Bone Jungle Museum Swamp Meteor Teeth'),
  // places and days out
  card('Seaside', 'Sand Shell Bucket Spade Wave Seagull Crab Rock Pier Chips Donkey Kite'),
  card('School', 'Teacher Desk Pencil Ruler Book Bell Uniform Homework Assembly Register Rubber Playtime'),
  card('Airport', 'Plane Passport Suitcase Ticket Pilot Queue Gate Runway Seatbelt Window Luggage Trolley'),
  card('Camping', 'Tent Torch Campfire Sleeping Compass Stars Caravan Stove Wellies Flask Rucksack Midge'),
  card('Funfair', 'Dodgems Carousel Prize Ticket Teacups Queue Balloon Coconut Waltzer Slide Hotdog Ride'),
  card('Park', 'Swing Slide Seesaw Bench Duck Pond Tree Kite Scooter Dog Picnic Fountain'),
  card('Supermarket', 'Trolley Basket Till Queue Shelf Aisle Receipt Coupon Scanner Freezer Bakery Bag'),
  card('Hospital', 'Nurse Doctor Bed Plaster Bandage Crutches Waiting Mask Trolley Curtain Gloves Grapes'),
  card('Library', 'Book Shelf Card Quiet Story Desk Computer Comic Atlas Chair Stamp Poster'),
  card('Restaurant', 'Menu Waiter Chef Table Napkin Candle Bill Tip Fork Booking Dessert Starter'),
  card('Cinema', 'Popcorn Screen Ticket Seat Trailer Dark Nachos Speaker Poster Usher Straw Film'),
  card('Swimming pool', 'Goggles Armbands Float Slide Towel Locker Diving Splash Trunks Whistle Ladder Shower'),
  card('In town', 'Bank Bakery Library Church Cafe Museum Station Market Chemist Cinema School Garage'),
  // people and stories
  card('Jobs', 'Doctor Teacher Chef Farmer Pilot Dentist Vet Builder Postman Plumber Artist Baker'),
  card('Fairy tales', 'Witch Wolf Prince Queen Giant Dragon Castle Fairy Frog Magic Slipper Apple'),
  card('Pirates', 'Ship Treasure Map Parrot Island Anchor Sword Flag Captain Plank Cannon Eyepatch'),
  card('Space', 'Rocket Moon Sun Star Planet Alien Comet Saturn Mars Orbit Meteor Galaxy'),
  card('Castles', 'King Queen Knight Moat Tower Throne Crown Shield Jester Dragon Horse Armour'),
  card('Magic', 'Wand Potion Spell Cauldron Broom Hat Rabbit Cloak Unicorn Cards Wizard Crystal'),
  card('Superheroes', 'Cape Mask Villain Gadget Sidekick Secret Flying Strength Laser Rescue City Boots'),
  // fun and games
  card('Sports', 'Football Tennis Rugby Cricket Golf Netball Hockey Boxing Skiing Darts Rowing Judo'),
  card('At the match', 'Goal Referee Whistle Stadium Crowd Scarf Penalty Trophy Pitch Keeper Chant Pie'),
  card('Music', 'Piano Guitar Drum Violin Flute Trumpet Banjo Recorder Harp Triangle Singer Tuba'),
  card('Toy box', 'Teddy Lego Doll Puzzle Yoyo Kite Robot Marbles Train Ball Puppet Dice'),
  card('Party games', 'Charades Bingo Twister Musical Parcel Balloon Quiz Limbo Hide Statues Tig Raffle'),
  card('Playground games', 'Tag Skipping Conkers Marbles Football Hula Catch Leapfrog Chase Rounders Clapping Hide'),
  card('Art and craft', 'Paint Glue Glitter Crayon Scissors Paper Clay Brush Sticker Chalk Stencil Apron'),
  // the year
  card('Christmas', 'Tree Santa Reindeer Stocking Present Cracker Turkey Snowman Tinsel Sleigh Carol Elf'),
  card('Birthday', 'Cake Candle Present Balloon Card Party Banner Wish Games Invite Ribbon Hat'),
  card('Halloween', 'Pumpkin Witch Ghost Bat Skeleton Spider Costume Sweets Broom Vampire Mummy Cobweb'),
  card('Winter', 'Snow Ice Scarf Gloves Sledge Robin Frost Fire Cocoa Icicle Wellies Puddle'),
  card('Summer holiday', 'Suitcase Beach Pool Suncream Postcard Passport Hotel Lolly Sunhat Caravan Camera Flight'),
  card('Weather', 'Rain Snow Wind Sunshine Fog Thunder Cloud Heatwave Frost Hail Storm Puddle'),
  card('Wedding', 'Bride Groom Ring Cake Dress Flowers Speech Dancing Church Confetti Photo Kiss'),
  // things
  card('Getting about', 'Car Bus Train Bike Plane Boat Tram Taxi Scooter Lorry Tractor Canoe'),
  card('Clothes', 'Hat Scarf Gloves Socks Shoes Coat Jumper Shorts Dress Pyjamas Belt Wellies'),
  card('The body', 'Nose Ear Eye Mouth Hand Foot Knee Elbow Tongue Hair Thumb Tummy'),
  card('In a handbag', 'Keys Purse Phone Lipstick Tissue Mints Glasses Receipt Pen Comb Coins Brolly'),
  card('Gadgets', 'Phone Tablet Camera Telly Radio Laptop Watch Console Printer Speaker Drone Torch'),
];
