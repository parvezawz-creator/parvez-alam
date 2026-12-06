export interface QuizQuestionServer {
  id: string;
  category: string;
  prompt: string;
  options: string[];
  correctIndex: number;
}

export const QUIZ_BANK: QuizQuestionServer[] = [
  {
    id: 'q1',
    category: 'Cricket',
    prompt: 'How many legal deliveries constitute a standard over in T20 international cricket?',
    options: ['5 balls', '6 balls', '8 balls', '4 balls'],
    correctIndex: 1,
  },
  {
    id: 'q2',
    category: 'Chess',
    prompt: 'Which chess piece can only ever move diagonally and remains on its starting square colour?',
    options: ['Knight', 'Rook', 'Bishop', 'Queen'],
    correctIndex: 2,
  },
  {
    id: 'q3',
    category: 'Cue Sports',
    prompt: 'In standard 8 Ball Pool, what colour is the 8-ball?',
    options: ['Royal Blue', 'Jet Black', 'Crimson Red', 'Gold'],
    correctIndex: 1,
  },
  {
    id: 'q4',
    category: 'Football',
    prompt: 'From what distance is a standard penalty kick taken in association football?',
    options: ['10 yards', '12 yards', '15 yards', '18 yards'],
    correctIndex: 1,
  },
  {
    id: 'q5',
    category: 'Board Games',
    prompt: 'In Ludo, how many tokens does each player control from yard to home?',
    options: ['2 tokens', '3 tokens', '4 tokens', '6 tokens'],
    correctIndex: 2,
  },
  {
    id: 'q6',
    category: 'Carrom',
    prompt: 'In Carrom, what must a player do immediately after pocketing the red Queen?',
    options: ['Skip the next turn', 'Pocket one of their own coins to cover it', 'Return two opponent coins', 'Double the striker size'],
    correctIndex: 1,
  },
  {
    id: 'q7',
    category: 'Tech & Security',
    prompt: 'Which cryptographic property makes SHA-256 commit-reveal schemes fair for game RNG?',
    options: ['Reversible encryption', 'Pre-image resistance before seed reveal', 'Client-side seed editing', 'Plaintext headers'],
    correctIndex: 1,
  },
  {
    id: 'q8',
    category: 'Science',
    prompt: 'Which planet in our solar system has the highest number of confirmed moons?',
    options: ['Jupiter', 'Saturn', 'Uranus', 'Neptune'],
    correctIndex: 1,
  },
  {
    id: 'q9',
    category: 'Cricket',
    prompt: 'What is the maximum number of overs a single bowler can bowl in a 20-over T20 match?',
    options: ['2 overs', '4 overs', '5 overs', '6 overs'],
    correctIndex: 1,
  },
  {
    id: 'q10',
    category: 'Chess',
    prompt: 'When castling kingside with White, which two squares do the King and Rook occupy afterward?',
    options: ['King on g1, Rook on f1', 'King on f1, Rook on g1', 'King on h1, Rook on e1', 'King on c1, Rook on d1'],
    correctIndex: 0,
  },
];
