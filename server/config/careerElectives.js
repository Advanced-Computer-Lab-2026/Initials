const both = ['CS', 'DMET'];
const cs = ['CS'];
const dmet = ['DMET'];

const software = 'Software Engineering';
const ai = 'AI & Data Science';
const networking = 'Networking';
const embedded = 'Embedded Systems';
const security = 'Cybersecurity';

// GUC's CS and DMET elective catalogues, with career and skill tags curated for the app.
const electives = [
  ['CSEN 905', 'Mobile and Pervasive Computing', both, 9, [],
    [networking, software], ['computer networks', 'distributed systems', 'software design', 'mobile computing', 'mobile application design']],
  ['CSEN 906', 'Constraint Programming', both, 9, ['CSEN 403'],
    [ai, software], ['constraint solving', 'software design', 'combinatorial optimization', 'constraint modeling']],
  ['CSEN 907', 'Knowledge Representation and Reasoning', both, 9, ['CSEN 901'],
    [ai], ['knowledge representation', 'formal logic', 'automated reasoning']],
  ['CSEN 910', 'Sensor Networks', both, 9, [],
    [networking, embedded, security], ['computer networks', 'distributed systems', 'sensor systems', 'network security',
      'network routing', 'sensor programming', 'sensor network security']],
  ['CSEN 911', 'Data Mining', cs, 9, ['CSEN 501'],
    [ai], ['data analysis', 'machine learning', 'predictive modeling', 'model validation']],
  ['DMET 911', 'Data Mining', dmet, 9, [],
    [ai], ['data analysis', 'machine learning', 'predictive modeling', 'clustering', 'association rules']],
  ['CSEN 1004', 'Fuzzy Logic Control & Hybrid Systems', both, 10, [],
    [embedded, ai], ['control systems', 'fuzzy logic', 'hybrid systems']],
  ['CSEN 1005', 'Neural Networks', both, 10, [],
    [ai], ['machine learning', 'neural networks']],
  ['CSEN 1016', 'Pattern Recognition & Data Mining', both, 10, [],
    [ai], ['machine learning', 'data analysis', 'pattern recognition', 'classification']],
  ['CSEN 909', 'Human Computer Interaction', dmet, 9, ['CSEN 401'],
    [software], ['user interface design', 'usability evaluation', 'interaction design', 'user research']],
  // The catalogue lists DSP as COMM 602. The DMET study plan uses DMET 603 for DSP.
  ['DMET xxx', 'Digital Video Communications', dmet, 9, ['DMET 603', 'DMET 703'],
    [networking], ['computer networks', 'video streaming', 'video compression', 'error resilience']],
].map(([code, name, majors, semester, prerequisites, paths, skills]) => ({
  code, name, majors, semester, prerequisites, paths, skills,
}));

// Generated courses used these official codes before the catalogue was added.
const displacedDemoCourses = [
  { code: 'CSEN 907', name: 'Machine Learning', demoCode: 'DEMO CSEN 907' },
  { code: 'CSEN 909', name: 'Cloud Computing', demoCode: 'DEMO CSEN 909' },
  { code: 'CSEN 1005', name: 'Natural Language Processing', demoCode: 'DEMO CSEN 1005' },
];

const catalogueNames = new Map(electives.map(({ code, name }) => [code, name]));

function isCatalogueElective(course) {
  return course?.courseType === 'elective' && typeof course.name === 'string'
    && catalogueNames.get(course.courseCode) === course.name;
}

module.exports = { electives, displacedDemoCourses, isCatalogueElective };
