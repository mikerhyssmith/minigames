// The questions. Each entry is a pair that can be answered with the same kind of thing, so that an
// answer to one could pass as an answer to the other; which of the two is the real one is drawn from the
// seed. '{name}' is a random player of the round, the same one in both. Only characters the pixel font
// has (test/minigames/imposter.test.ts). MINIGAMES.imposter.variants must equal the number of pairs.

export type Kind = 'text' | 'number' | 'who'; // who: the answer is a player in the room

export interface QuestionPair { kind: Kind; pair: readonly [string, string] }

const text = (a: string, b: string): QuestionPair => ({ kind: 'text', pair: [a, b] });
const number = (a: string, b: string): QuestionPair => ({ kind: 'number', pair: [a, b] });
const who = (a: string, b: string): QuestionPair => ({ kind: 'who', pair: [a, b] });

export const QUESTIONS: readonly QuestionPair[] = [
  // about somebody in the room
  text('What will {name} be arrested for one day?', 'What will {name} be famous for one day?'),
  text('Describe {name} in one word.', 'What one word would {name} use to describe themselves?'),
  text('What would {name} blow a lottery win on?', 'What does {name} waste the most money on?'),
  text('What is {name} thinking about right now?', 'What does {name} dream about at night?'),
  text('What would {name} do if they were invisible for a day?', 'What would {name} do if they ran the country for a day?'),
  text('If {name} were an animal, which one?', 'What pet should {name} get?'),
  text('What job would {name} be terrible at?', 'What job would {name} be weirdly brilliant at?'),
  text("What should {name}'s warning label say?", "What should {name}'s dating profile say?"),
  text('What would {name} take to a desert island?', 'What does {name} never leave the house without?'),
  text("What is the strangest thing in {name}'s search history?", "What is the strangest thing in {name}'s house?"),
  text('What song should play when {name} walks into a room?', 'What song does {name} sing in the shower?'),
  text('What would {name} complain about on holiday?', 'What would {name} complain about in a restaurant?'),
  text('What will {name} be like at 90?', 'What was {name} like at school?'),
  text('What would make {name} storm out of a wedding?', 'What would make {name} storm out of a dinner party?'),

  // about you
  text('What do you think about in the shower?', 'What do you think about when you cannot sleep?'),
  text('What is the worst present you have ever been given?', 'What is the worst present you have ever given?'),
  text('What do you eat when you are sad?', 'What could you happily eat every single day?'),
  text('What is your most useless talent?', 'What are you better at than everyone in this room?'),
  text('What was the last thing you lied about?', 'What was the last thing you felt guilty about?'),
  text('What do you do when nobody else is home?', 'What would you hate to be walked in on doing?'),
  text('What gives you the ick on a date?', 'What would make you move out of a shared house?'),
  text('Who would play you in the film of your life?', 'Which celebrity would you like to be stuck in a lift with?'),
  text('What is your most ridiculous fear?', 'What scared you most as a child?'),
  text('What song are you embarrassed to love?', 'What is your karaoke song?'),
  text('What was your worst ever fashion choice?', 'What do you own that should be thrown away?'),
  text('What did you want to be when you grew up?', 'What job would you be sacked from fastest?'),
  text('What excuse gets you out of plans?', 'What excuse do you use when you are late?'),
  text('What would your autobiography be called?', 'What should it say on your gravestone?'),
  text('What do you pretend to like?', 'What do you pretend to understand?'),
  text('What is the pettiest reason you have gone off someone?', 'What is the pettiest thing you have argued about?'),
  text('What would you do if you were invisible for a day?', 'What would you do if you could not get caught?'),
  text('What is the worst thing to say on a first date?', 'What is the worst thing to say in a job interview?'),
  text('What could get you thrown out of a supermarket?', 'What could get you thrown out of a gym?'),
  text('What is at the back of your fridge right now?', 'What is under your bed right now?'),
  text('What does your family always argue about?', 'What do couples always argue about?'),
  text('What do you eat when you are hungover?', 'What do you eat when you cannot be bothered to cook?'),
  text('What do you watch when nobody is judging you?', 'What have you watched far too many times?'),
  text('What do you spend too much money on?', 'What would you buy first if you won the lottery?'),
  text('What was your most embarrassing moment at school?', 'What was your most embarrassing moment at work?'),
  text('What would your ex say is your worst habit?', 'What would your mum say is your worst habit?'),
  text('What do people always get wrong about you?', 'What do people notice first about you?'),
  text('What would you never admit to your boss?', 'What would you never admit to your parents?'),

  // numbers
  number('How many minutes have you spent on the toilet today?', 'How many times have you checked your phone today?'),
  number('How many times a week do you exercise? Honestly.', 'How many times a week do you eat rubbish?'),
  number('How many days could you go without your phone?', 'How many days could you go without a shower?'),
  number('How old were you when you had your first kiss?', 'How old were you when you first told a really big lie?'),
  number('How many people have you blocked on your phone?', 'How many people have you had a crush on?'),
  number('Out of 10, how good a kisser are you?', 'Out of 10, how good a driver are you?'),
  number('Out of 10, how attractive do you feel today?', 'Out of 10, how well is your life going?'),
  number('How many pairs of pants do you own?', 'How many pairs of shoes do you own?'),
  number('How many times have you cried this year?', 'How many times have you faked being ill?'),
  number('How many minutes late are you usually?', 'How many minutes do you take to get ready?'),
  number('How many people in this room would you lend money to?', 'How many people in this room could you beat in a fight?'),
  number('How many hours a day do you spend on your phone?', 'How many hours did you sleep last night?'),
  number('How many pounds would you want to shave your head?', 'How many pounds would you want to text your ex?'),
  number('What age do you feel inside?', 'What age did you peak?'),

  // who in this room
  who('Who here would last longest in a zombie apocalypse?', 'Who here would you want on a desert island?'),
  who('Who here is most likely to be arrested?', 'Who here is most likely to be thrown out of a pub quiz?'),
  who('Who here is worst at keeping a secret?', 'Who here would you never hand your unlocked phone?'),
  who('Who here takes longest to get ready?', 'Who here looks in the mirror the most?'),
  who('Who here would cry first on a reality show?', 'Who here would be voted off a reality show first?'),
  who('Who here is the worst loser?', 'Who here is the most smug winner?'),
  who('Who here has the worst taste in music?', 'Who here has the worst taste in partners?'),
  who('Who here would you call in a real emergency?', 'Who here would help you hide a body?'),
  who('Who here is most likely to become famous?', 'Who here is most likely to become a millionaire?'),
  who('Who here falls asleep at parties?', 'Who here leaves parties without saying goodbye?'),
  who('Who here is the worst driver?', 'Who here is the worst cook?'),
  who('Who here practises arguments in the shower?', 'Who here has definitely searched for their own name?'),
  who('Who here would be the worst flatmate?', 'Who here would be the worst boss?'),
  who('Who here would accidentally join a cult?', 'Who here would accidentally start a cult?'),
  who('Who here still owes someone money?', 'Who here never buys their round?'),
  who('Who here would survive longest in prison?', 'Who here would be running the prison in a week?'),
];
