export interface LessonStep {
  title: string;
  explanation: string;
  example: string;
}

export interface Lesson {
  id: number;
  subject: string;
  chapter: string;
  chapterId: number;
  title: string;
  steps: LessonStep[];
}

export interface LessonProgress {
  lessonId: number;
  stepIndex: number;
  completed: boolean;
  updatedAt: string;
}

export const LESSON_CONTENT: Lesson[] = [
  {
    id: 1001,
    subject: 'Mathematics',
    chapter: 'Calculus',
    chapterId: 101,
    title: 'Introduction to Calculus',
    steps: [
      {
        title: 'What is Calculus?',
        explanation: 'Calculus is the mathematics of change. It helps us study motion, growth, and quantities that vary continuously.',
        example: 'We can use calculus to understand how the speed of a car changes over time.'
      },
      {
        title: 'Understanding Limits',
        explanation: 'A limit describes the value a function approaches as its input gets closer to a particular number.',
        example: 'For f(x) = x + 2, as x approaches 3, f(x) approaches 5.'
      },
      {
        title: 'Introduction to Derivatives',
        explanation: 'A derivative measures how quickly a quantity changes at a particular point.',
        example: 'The derivative of position with respect to time gives instantaneous velocity.'
      },
      {
        title: 'Lesson Summary',
        explanation: 'Calculus helps us understand change. Limits and derivatives are two important foundations.',
        example: 'A limit tells us what value is approached; a derivative tells us the rate of change.'
      }
    ]
  },
  {
    id: 1002,
    subject: 'Mathematics',
    chapter: 'Calculus',
    chapterId: 101,
    title: 'Understanding Limits',
    steps: [
      {
        title: 'Approaching a Value',
        explanation: 'A limit focuses on what happens as the input approaches a number, even if the function is not defined at that number.',
        example: 'As x approaches 2, x squared approaches 4.'
      },
      {
        title: 'Limits from Both Sides',
        explanation: 'A two-sided limit exists when the left-hand and right-hand limits agree.',
        example: 'For f(x) = x + 1, both sides approach 3 as x approaches 2.'
      },
      {
        title: 'Evaluating Simple Limits',
        explanation: 'For continuous functions, many limits can be evaluated by direct substitution.',
        example: 'The limit of 2x + 3 as x approaches 4 is 11.'
      }
    ]
  },
  {
    id: 1003,
    subject: 'Mathematics',
    chapter: 'Algebra',
    chapterId: 102,
    title: 'Linear Equations',
    steps: [
      {
        title: 'What is a Linear Equation?',
        explanation: 'A linear equation has variables raised only to the first power.',
        example: '2x + 3 = 11 is a linear equation.'
      },
      {
        title: 'Solving for the Variable',
        explanation: 'Use inverse operations on both sides to isolate the unknown variable.',
        example: '2x + 3 = 11 becomes 2x = 8, so x = 4.'
      },
      {
        title: 'Checking the Answer',
        explanation: 'Substitute your answer into the original equation to verify it.',
        example: 'When x = 4, 2(4) + 3 = 11.'
      }
    ]
  },
  {
    id: 2001,
    subject: 'Physics',
    chapter: 'Laws of Motion',
    chapterId: 201,
    title: "Newton's Laws of Motion",
    steps: [
      {
        title: 'First Law: Inertia',
        explanation: 'An object remains at rest or continues moving at constant velocity unless acted upon by a net external force.',
        example: 'A stationary football stays still until someone kicks it.'
      },
      {
        title: 'Second Law: Force',
        explanation: 'Net force equals mass multiplied by acceleration: F = ma.',
        example: 'A 2 kg object accelerating at 3 m/s² experiences a net force of 6 N.'
      },
      {
        title: 'Third Law: Action and Reaction',
        explanation: 'When one object exerts a force on another, the second exerts an equal and opposite force on the first.',
        example: 'A rocket pushes exhaust gases backward, and the gases push the rocket forward.'
      }
    ]
  },
  {
    id: 3001,
    subject: 'Chemistry',
    chapter: 'Chemical Bonding',
    chapterId: 301,
    title: 'Ionic and Covalent Bonds',
    steps: [
      {
        title: 'Why Atoms Form Bonds',
        explanation: 'Atoms form chemical bonds when interactions between them produce a more stable arrangement.',
        example: 'Sodium and chlorine can form the ionic compound sodium chloride.'
      },
      {
        title: 'Ionic Bonding',
        explanation: 'Ionic bonding involves electrostatic attraction between oppositely charged ions.',
        example: 'Sodium loses an electron and chlorine gains one, forming Na+ and Cl−.'
      },
      {
        title: 'Covalent Bonding',
        explanation: 'Covalent bonds form when atoms share electron pairs.',
        example: 'Two hydrogen atoms share electrons to form an H₂ molecule.'
      }
    ]
  }
];