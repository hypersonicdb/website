const preference = 'My daughter loves strawberries.';
const question = 'What fruit should I buy for my daughter?';

export const stories = [
  {
    id: 'demo', topic: 'Recall', title: 'Say it once.',
    lines: [
      ['You · January', preference],
      ['You · April', question],
      ['HyperSonic', `FIND "${question}" in CONTEXT [preference] TAXONOMY [sphere.personal]`, preference],
      ['Your AI', 'Strawberries. You told me she loves them.'],
    ],
    action: 'HyperSonic would save the conversation.',
    explanation: 'It would connect your daughter to the fruit she likes and keep your original words. Months later, a question about shopping would bring that message back. HyperSonic uses its own query language, AQL, to find facts in memory. It typically returns a match within 3 ms.',
  },
  {
    id: 'context', topic: 'Context', title: 'Remember the place. Forget the name.',
    lines: [
      ['You', 'What was that little restaurant we visited in Italy?'],
      ['Your AI', 'The one in Rome or the one by the lake?'],
      ['You', 'By the lake. It was raining.'],
      ['Your AI', 'La Terrazza in Bellagio. You went there last September.'],
    ],
    action: 'HyperSonic would narrow the search with each clue.',
    explanation: 'You know the country, the view and the weather. HyperSonic would find memories where those details appear together. You can leave out the name, the ID and even the exact words you used.',
    control: 'Choose a clue to narrow the search',
    views: [
      ['Italy', '1,284 memories', 'Trips, meals, train rides and more.'],
      ['Restaurant', '126 memories', 'Meals in Italy, from Rome to Bellagio.'],
      ['By the lake', '12 memories', 'Only restaurants by the water in Italy.'],
      ['Rainy afternoon', '1 memory', 'La Terrazza · Bellagio · Last September'],
    ],
  },
  {
    id: 'history', topic: 'History', title: 'People change. Memories stay.',
    lines: [
      ['2016', 'Anna lives in London. She has long blonde hair.'],
      ['2021', 'Anna moved to Paris.'],
      ['2025', 'Anna cut her hair short.'],
    ],
    action: 'HyperSonic is time-aware.',
    explanation: 'Ask where Anna lived in 2022 and you get Paris. Ask about her hair that same year and you get the description from 2016. HyperSonic keeps the history of each property, so a new fact changes only what it describes.',
  },
  {
    id: 'identity', topic: 'Identity', title: 'Who is Alex?',
    lines: [],
    action: 'Choose how to identify Alex.',
    explanation: 'Change the rule to see which records match and which source supplies the name. Other fields use the latest matching values.',
  },
  {
    id: 'semantic', topic: 'Semantic', title: 'From words to meaning.',
    lines: [],
    action: 'Every connection leads back to the original words.',
    explanation: 'HyperSonic would keep the original message or file intact. Each entity and relationship would point to the exact words it came from, down to a message in a conversation or a passage in a file.',
  },
  {
    id: 'connections', topic: 'Connections', title: 'One evening. Many ways back.',
    lines: [
      ['You · September', 'Sarah introduced me to David at a jazz concert in Barcelona last summer.'],
      ['You · Six months later', 'Who introduced me to that guy I met at a concert in Spain?'],
      ['Your AI', 'Sarah introduced you to David.'],
    ],
    action: 'HyperSonic would keep the whole event together.',
    explanation: 'One connection can include you, Sarah, David, the concert, the city and the date. This is called a hyperrelation. Start with the people to find the place, or with the place to find the people.',
  },
  {
    id: 'sources', topic: 'Sources', title: 'Is James moving to New York?',
    lines: [
      ['James · Message', 'I’m considering moving to New York.'],
      ['Sarah · Conversation', 'I think James is leaving next month.'],
      ['Calendar', 'Apartment viewing, Manhattan.'],
      ['Your AI', 'Possibly. James mentioned it, but he hasn’t confirmed a move.'],
    ],
    action: 'HyperSonic would track where each detail came from.',
    explanation: 'Each piece of information can carry a source, a date and a reliability rating. Your AI can distinguish what James said from what Sarah thinks.',
  },
  {
    id: 'dreaming', topic: 'Dreaming', title: 'What happens between conversations?',
    lines: [
      ['Maya · Calendar', 'Concert with Leo at the Jazz Club.'],
      ['Maya · Diary', 'Dinner with Anna at La Terrazza.'],
      ['New insight · Inferred', 'Maya might enjoy a dinner and jazz night with friends.'],
    ],
    action: 'Dreaming connects memories between conversations.',
    explanation: 'When things go quiet, HyperSonic would revisit earlier events and look for patterns. It could suggest an evening out for Maya while keeping the suggestion separate from what she actually wrote.',
  },
];
