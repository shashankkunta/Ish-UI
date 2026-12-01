
import { Exam } from '../models/exam';

export const MOCK_EXAMS: Exam[] = [
  {
    id: 10001,
    title: 'Introduction to Calculus Quiz',
    subject: 'Mathematics',
    type: 'chapter',
    chapterId: 101,
    description: 'Test your understanding of limits, derivatives, and rates of change.',
    durationMinutes: 10,
    passingPercentage: 70,
    questions: [
      {
        id: 1,
        question: 'What does calculus primarily study?',
        options: [
          'Only whole numbers',
          'Change and accumulation',
          'Chemical reactions',
          'The classification of shapes'
        ],
        correctAnswerIndex: 1,
        explanation: 'Calculus studies change through derivatives and accumulation through integrals.',
        difficulty: 'easy'
      },
      {
        id: 2,
        question: 'What does a limit describe?',
        options: [
          'The value a function approaches',
          'The maximum possible number',
          'The number of variables',
          'The area of a rectangle'
        ],
        correctAnswerIndex: 0,
        explanation: 'A limit describes the value a function approaches as its input approaches a specified value.',
        difficulty: 'easy'
      },
      {
        id: 3,
        question: 'What is the derivative of x²?',
        options: ['x', '2x', 'x³', '2'],
        correctAnswerIndex: 1,
        explanation: 'Using the power rule, the derivative of x² is 2x.',
        difficulty: 'medium'
      },
      {
        id: 4,
        question: 'What does the derivative represent geometrically?',
        options: [
          'The area under the curve',
          'The length of the curve',
          'The slope of the tangent line',
          'The y-intercept'
        ],
        correctAnswerIndex: 2,
        explanation: 'The derivative at a point represents the slope of the tangent line at that point.',
        difficulty: 'medium'
      },
      {
        id: 5,
        question: 'What is the limit of 2x + 1 as x approaches 3?',
        options: ['3', '5', '6', '7'],
        correctAnswerIndex: 3,
        explanation: 'Substitute x = 3 into the continuous function: 2(3) + 1 = 7.',
        difficulty: 'easy'
      }
    ]
  },
  {
    id: 10002,
    title: 'Linear Equations Quiz',
    subject: 'Mathematics',
    type: 'chapter',
    chapterId: 102,
    description: 'Practice solving linear equations and understanding variables.',
    durationMinutes: 10,
    passingPercentage: 70,
    questions: [
      {
        id: 6,
        question: 'Solve: x + 5 = 12',
        options: ['5', '7', '12', '17'],
        correctAnswerIndex: 1,
        explanation: 'Subtract 5 from both sides: x = 7.',
        difficulty: 'easy'
      },
      {
        id: 7,
        question: 'Solve: 3x = 18',
        options: ['3', '6', '9', '15'],
        correctAnswerIndex: 1,
        explanation: 'Divide both sides by 3 to get x = 6.',
        difficulty: 'easy'
      },
      {
        id: 8,
        question: 'Which equation is linear?',
        options: [
          'x² + 2 = 0',
          '2x + 3 = 9',
          'x³ = 8',
          '1/x = 4'
        ],
        correctAnswerIndex: 1,
        explanation: 'A linear equation has variables raised only to the first power.',
        difficulty: 'medium'
      },
      {
        id: 9,
        question: 'Solve: 2x - 4 = 10',
        options: ['3', '5', '7', '14'],
        correctAnswerIndex: 2,
        explanation: 'Add 4 to both sides, then divide by 2: x = 7.',
        difficulty: 'medium'
      },
      {
        id: 10,
        question: 'What is the slope of y = 4x + 2?',
        options: ['2', '4', '6', '-4'],
        correctAnswerIndex: 1,
        explanation: 'In y = mx + b, the coefficient m is the slope.',
        difficulty: 'easy'
      }
    ]
  },
  {
    id: 20001,
    title: "Newton's Laws Quiz",
    subject: 'Physics',
    type: 'chapter',
    chapterId: 201,
    description: 'Test force, motion, inertia, and Newton’s laws.',
    durationMinutes: 10,
    passingPercentage: 70,
    questions: [
      {
        id: 11,
        question: 'What is Newton’s first law commonly called?',
        options: [
          'Law of gravity',
          'Law of inertia',
          'Law of energy',
          'Law of pressure'
        ],
        correctAnswerIndex: 1,
        explanation: 'Newton’s first law is the law of inertia.',
        difficulty: 'easy'
      },
      {
        id: 12,
        question: 'Which equation represents Newton’s second law for constant mass?',
        options: ['F = ma', 'E = mc²', 'V = IR', 'P = IV'],
        correctAnswerIndex: 0,
        explanation: 'Net force equals mass multiplied by acceleration.',
        difficulty: 'easy'
      },
      {
        id: 13,
        question: 'What is the SI unit of force?',
        options: ['Joule', 'Watt', 'Newton', 'Pascal'],
        correctAnswerIndex: 2,
        explanation: 'Force is measured in newtons (N).',
        difficulty: 'easy'
      },
      {
        id: 14,
        question: 'A 2 kg object accelerates at 3 m/s². What is the net force?',
        options: ['1 N', '5 N', '6 N', '9 N'],
        correctAnswerIndex: 2,
        explanation: 'F = ma = 2 × 3 = 6 N.',
        difficulty: 'medium'
      },
      {
        id: 15,
        question: 'Newton’s third law states that forces occur in:',
        options: [
          'Equal and opposite pairs',
          'Only one direction',
          'Increasing magnitudes',
          'Random directions'
        ],
        correctAnswerIndex: 0,
        explanation: 'When one object exerts a force on another, the second exerts an equal and opposite force on the first.',
        difficulty: 'medium'
      }
    ]
  },
  {
    id: 30001,
    title: 'Chemical Bonding Quiz',
    subject: 'Chemistry',
    type: 'chapter',
    chapterId: 301,
    description: 'Understand ionic bonds, covalent bonds, and electron sharing.',
    durationMinutes: 10,
    passingPercentage: 70,
    questions: [
      {
        id: 16,
        question: 'What happens in an ionic bond?',
        options: [
          'Atoms share all their protons',
          'Electrons are transferred, forming oppositely charged ions',
          'Neutrons are exchanged',
          'Atoms become identical'
        ],
        correctAnswerIndex: 1,
        explanation: 'Ionic bonding involves electrostatic attraction between oppositely charged ions formed through electron transfer.',
        difficulty: 'easy'
      },
      {
        id: 17,
        question: 'What happens in a covalent bond?',
        options: [
          'Electrons are shared',
          'Protons are transferred',
          'Neutrons are shared',
          'All electrons disappear'
        ],
        correctAnswerIndex: 0,
        explanation: 'Covalent bonds involve shared pairs of electrons.',
        difficulty: 'easy'
      },
      {
        id: 18,
        question: 'Which compound is commonly considered ionic?',
        options: ['H₂O', 'CO₂', 'NaCl', 'CH₄'],
        correctAnswerIndex: 2,
        explanation: 'Sodium chloride contains sodium and chloride ions.',
        difficulty: 'easy'
      },
      {
        id: 19,
        question: 'Which molecule contains covalent bonds?',
        options: ['NaCl', 'H₂O', 'MgO', 'KBr'],
        correctAnswerIndex: 1,
        explanation: 'Water contains covalent bonds between oxygen and hydrogen atoms.',
        difficulty: 'medium'
      },
      {
        id: 20,
        question: 'What charge does an atom acquire when it loses one electron?',
        options: ['-1', '0', '+1', '+2'],
        correctAnswerIndex: 2,
        explanation: 'Losing one negatively charged electron produces a +1 ion.',
        difficulty: 'medium'
      }
    ]
  }
];
