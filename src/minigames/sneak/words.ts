// What people draw in Sneak Peek. Each row is four things that look alike half drawn: an answer comes
// with one other from its row, and two from another row, so a glimpse of ears is not enough.
//
// Every word is one object a fingertip can draw in 25 seconds, known by its outline (docs/drawing.md):
// no scenes, actions or feelings. At most 11 letters (test/minigames/sneak.test.ts); 24 rows, for logic.ts.
export const ROWS: readonly (readonly [string, string, string, string])[] = [
  ['cat', 'dog', 'fox', 'rabbit'],
  ['sheep', 'cow', 'pig', 'horse'],
  ['fish', 'shark', 'whale', 'dolphin'],
  ['snake', 'worm', 'snail', 'caterpillar'],
  ['bee', 'butterfly', 'ladybird', 'spider'],
  ['duck', 'owl', 'penguin', 'chicken'],
  ['crab', 'octopus', 'jellyfish', 'turtle'],
  ['car', 'bus', 'train', 'tractor'],
  ['boat', 'submarine', 'rocket', 'plane'],
  ['sun', 'moon', 'star', 'cloud'],
  ['tree', 'cactus', 'flower', 'mushroom'],
  ['apple', 'cherry', 'tomato', 'strawberry'],
  ['banana', 'carrot', 'chilli', 'pencil'],
  ['cake', 'burger', 'sandwich', 'cheese'],
  ['pizza', 'clock', 'wheel', 'doughnut'],
  ['ice cream', 'lollipop', 'balloon', 'light bulb'],
  ['house', 'castle', 'tent', 'igloo'],
  ['crown', 'top hat', 'helmet', 'party hat'],
  ['sock', 'boot', 'glove', 'trousers'],
  ['umbrella', 'kite', 'parachute', 'lamp'],
  ['teapot', 'mug', 'bucket', 'vase'],
  ['key', 'hammer', 'spoon', 'toothbrush'],
  ['ghost', 'snowman', 'robot', 'skeleton'],
  ['chair', 'table', 'bed', 'toilet'],
];
