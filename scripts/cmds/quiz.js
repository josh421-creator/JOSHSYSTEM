import { panel } from "../../utils/menu.js";
import axios from "axios";
import fs from "fs";
import path from "path";

const ACCESS_TOKEN = process.env.ALOC_ACCESS_TOKEN || "";
const BASE_QUESTION_URL = "https://questions.aloc.com.ng/api/v2/q";

const CEREBRAS_URL = "https://api.cerebras.ai/v1/chat/completions";
// Set CEREBRAS_MODEL in .env if this model name is retired by Cerebras
const CEREBRAS_MODEL = process.env.CEREBRAS_MODEL || "llama-3.3-70b";

const CACHE_DIR = path.join(process.cwd(), "cache");
const LEADERBOARD_FILE = path.join(CACHE_DIR, "leaderboard.json");

/* ------------------------------------------------------------------ */
/*  1. ALOC subjects (served by the ALOC API)                          */
/* ------------------------------------------------------------------ */
const AVAILABLE_SUBJECTS = [
    "english", "mathematics", "commerce", "accounting", "biology",
    "physics", "chemistry", "englishlit", "government", "crk",
    "geography", "economics", "irk", "civiledu", "insurance",
    "currentaffairs", "history"
];

/* ------------------------------------------------------------------ */
/*  2. AI subjects (generated through the Cerebras API with axios)     */
/*     def(label, "focus topic | focus topic | ...")                   */
/* ------------------------------------------------------------------ */
const def = (label, topics) => ({
    label,
    topics: topics.split("|").map(t => t.trim())
});

// University courses (from the course list PDF)
const COURSES = {
    // ---- Year 1 ----
    cs130: def("CS 130 - Software Development", "software development life cycle models|version control and branching|testing strategies and test coverage|requirements and UML basics|debugging and code refactoring|algorithm design and flowcharts"),
    cs120: def("CS 120 - Introduction to Computer Systems", "number systems and base conversion|binary arithmetic and two's complement|logic gates and Boolean algebra|CPU, memory hierarchy and I/O|operating system basics|data representation (ASCII, floating point)"),
    ma110: def("MA 110 - Mathematics", "limits and continuity|differentiation rules and applications|integration techniques|sequences and series|complex numbers|matrices and determinants|functions and inverse functions"),
    la111: def("LA 111 - Communication Skills", "academic writing and referencing|report and memo structure|grammar and sentence construction|oral presentation skills|summary and comprehension|plagiarism and citation styles"),
    cs150: def("CS 150 - Introduction to Programming Fundamentals", "variables, types and operators|control flow and loops|functions and recursion|arrays and strings|pointers basics|output prediction of tricky snippets|pattern printing logic"),
    ph110: def("PH 110 - Physics", "kinematics and projectile motion|Newton's laws and friction|work, energy and power|momentum and collisions|waves and sound|electricity and circuits|heat and thermodynamics"),

    // ---- Year 2 ----
    ph212: def("PH 212 - Physics", "electromagnetism and Faraday's law|AC circuits and impedance|optics and interference|modern physics and quantum basics|semiconductors|oscillations and simple harmonic motion"),
    cs225: def("CS 225 - Operating Systems and Resource Management", "process scheduling algorithms (compute waiting times)|deadlock detection and avoidance (Banker's algorithm)|paging and page replacement (FIFO, LRU, Optimal)|synchronization, semaphores and race conditions|file systems and disk scheduling|virtual memory and thrashing|threads vs processes"),
    cs250: def("CS 250 - Data Structures, Algorithms and Programming (C)", "pointers and pointer arithmetic in C|dynamic memory (malloc, calloc, realloc, free)|linked lists, stacks and queues|binary trees and BST traversals|heaps and priority queues|graph traversal (BFS, DFS) and shortest paths|sorting algorithm complexity and stability|hashing and collision handling|Big-O analysis|output prediction of C code snippets|structs, unions and bit manipulation"),
    cs270: def("CS 270 - Digital Design", "Karnaugh map simplification|combinational circuits (adders, multiplexers, decoders)|flip-flops and sequential circuits|finite state machines|counters and registers|number codes (BCD, Gray)|timing and propagation delay"),
    cs230: def("CS 230 - Software Engineering", "SDLC models (waterfall, agile, spiral)|UML diagrams|design patterns|software testing levels and techniques|software metrics and cyclomatic complexity|requirements engineering|maintenance and configuration management"),
    cs235: def("CS 235 - Database Systems", "normalization (1NF to BCNF) and functional dependencies|SQL joins, subqueries and aggregation|ER modelling and mapping to relations|transactions and ACID properties|concurrency control and locking|indexing and B-trees|relational algebra"),
    ma210: def("MA 210 - Engineering Mathematics", "ordinary differential equations|Laplace transforms|Fourier series|partial derivatives and multiple integrals|vector calculus|linear algebra and eigenvalues|power series solutions"),
    cs220: def("CS 220 - Computer Architecture and Organization", "instruction cycle and addressing modes|pipelining hazards and speedup|cache mapping and hit ratio calculations|memory hierarchy and virtual memory|RISC vs CISC|bus structures and I/O interfacing|assembly language tracing|performance (CPI, MIPS, Amdahl's law)"),

    // ---- Year 3 ----
    cs361: def("CS 361 - Introduction to Web Programming", "HTML semantics and forms|CSS box model, flexbox and specificity|JavaScript DOM and events|HTTP methods and status codes|client vs server-side programming|cookies, sessions and web security basics|REST and JSON"),
    cs351: def("CS 351 - Numerical Analysis", "root finding (bisection, Newton-Raphson, secant)|interpolation (Lagrange, Newton)|numerical integration (trapezoidal, Simpson)|solving linear systems (Gauss, LU, Jacobi)|error analysis and convergence|numerical ODE methods (Euler, Runge-Kutta)"),
    cs350: def("CS 350 - Object Oriented Programming", "inheritance and polymorphism|virtual functions and abstract classes|constructors, destructors and copy semantics|operator overloading|templates and generics|exception handling|encapsulation and access control|output prediction of tricky OOP code"),
    cs301: def("CS 301 - Project Management", "project life cycle and WBS|CPM and PERT calculations|Gantt charts and scheduling|risk management|cost estimation (COCOMO)|team structure and agile management|quality assurance"),
    cs320: def("CS 320 - Computer Communication and Parallel Processing", "OSI and TCP/IP layers|IP addressing and subnetting calculations|routing algorithms|TCP congestion and flow control|Flynn's taxonomy|speedup and Amdahl's law|parallel programming models|error detection (CRC, parity)"),
    ma320: def("MA 320 - Statistics", "probability rules and Bayes' theorem|discrete and continuous distributions|hypothesis testing|confidence intervals|regression and correlation|sampling distributions and the central limit theorem|ANOVA"),
    cs345: def("CS 345 - Compiler Construction and Theory of Automata", "regular expressions and DFA/NFA conversion|context-free grammars and ambiguity|LL(1) and LR parsing tables|FIRST and FOLLOW sets|pumping lemma|Turing machines and decidability|lexical analysis|intermediate code generation and optimization"),

    // ---- Year 4 ----
    cs473: def("CS 473 - Human Computer Interface", "usability heuristics (Nielsen)|Fitts's law and Hick's law|user-centred design process|prototyping and evaluation methods|accessibility|interaction design principles|cognitive models"),
    cs445: def("CS 445 - Computer Security", "symmetric vs asymmetric cryptography|RSA calculations|hashing and digital signatures|SQL injection, XSS and CSRF|authentication and access control models|firewalls, IDS and network attacks|malware types|PKI and TLS"),
    cs480: def("CS 480 - Mobile Networks", "cellular concepts and frequency reuse|handoff and mobility management|GSM, UMTS, LTE and 5G architecture|multiple access (FDMA, TDMA, CDMA)|mobile IP|wireless propagation and path loss"),
    mg411: def("MG 411 - Management Skills and Entrepreneurship", "business plan structure|leadership and motivation theories|SWOT and market analysis|startup financing and break-even analysis|business ethics|management functions and organizational structures"),
    cs422: def("CS 422 - Real-Time Systems", "real-time scheduling (RMS, EDF) with utilization tests|hard vs soft real-time|priority inversion and inheritance|interrupts and latency|RTOS design|timing analysis and deadlines"),
    cs432: def("CS 432 - Object Oriented Software Engineering", "UML class, sequence and use case diagrams|design patterns (GoF)|SOLID principles|OO analysis and design|component-based design|OO testing"),
    cs400: def("CS 400 - Project Seminars", "research methodology|technical report writing|literature review|project proposal and evaluation|presentation and defence|ethics in computing research"),
    cs453: def("CS 453 - System Modelling and Simulation", "discrete-event simulation|random number generators and tests|queueing theory (M/M/1)|Monte Carlo simulation|model verification and validation|input modelling and distributions"),
    cs471: def("CS 471 - Introduction to Artificial Intelligence", "search algorithms (A*, BFS, DFS, heuristics)|adversarial search and alpha-beta pruning|propositional and first-order logic|Bayesian networks|machine learning basics|neural networks|constraint satisfaction problems|knowledge representation"),
    cs460: def("CS 460 - Internet Technologies", "DNS, HTTP and email protocols|web servers and application architectures|REST, SOAP and web services|CDNs and caching|cloud computing models|web security and HTTPS|client-server vs peer-to-peer")
};

// W3Schools topics
const W3 = {
    html: def("HTML", "semantic elements|forms and input validation|accessibility attributes|meta tags and SEO|HTML5 APIs|tables and iframes"),
    css: def("CSS", "specificity and cascade|flexbox and grid|positioning and stacking context|box model and margin collapse|selectors and pseudo-classes|animations and transitions|responsive design"),
    javascript: def("JavaScript", "closures and scope|hoisting and the temporal dead zone|this binding|prototypes and classes|event loop, promises and async/await|type coercion and equality|array methods and destructuring|output prediction of tricky snippets"),
    sql: def("SQL", "joins (inner, outer, self)|subqueries and CTEs|GROUP BY and HAVING|window functions|indexes and query optimization|constraints and normalization|NULL handling pitfalls"),
    python: def("Python", "list comprehensions and generators|decorators and closures|mutable default arguments and scoping|OOP, dunder methods and inheritance|exceptions and context managers|slicing and iterators|output prediction of tricky snippets"),
    java: def("Java", "OOP and polymorphism|collections framework|exceptions (checked vs unchecked)|generics and wildcards|multithreading and synchronization|String immutability and pooling|streams and lambdas|output prediction of tricky snippets"),
    php: def("PHP", "arrays and superglobals|sessions and cookies|OOP in PHP|PDO and prepared statements|type juggling pitfalls|file handling and security|include vs require"),
    c: def("C", "pointers and pointer arithmetic|memory allocation and leaks|structs, unions and enums|preprocessor macros|bitwise operators|string handling and buffer issues|undefined behaviour|output prediction of tricky snippets"),
    cpp: def("C++", "classes, inheritance and virtual functions|templates and STL containers|references vs pointers|smart pointers and RAII|operator overloading|move semantics|exception handling|output prediction of tricky snippets"),
    csharp: def("C#", "OOP and interfaces|LINQ|delegates and events|async/await|generics|value vs reference types|properties and indexers|garbage collection"),
    r: def("R", "vectors and data frames|apply family functions|ggplot2 basics|statistical functions|factors and lists|indexing and subsetting"),
    kotlin: def("Kotlin", "null safety|data classes and sealed classes|extension functions|coroutines|higher-order functions and lambdas|collections and sequences"),
    go: def("Go", "goroutines and channels|slices vs arrays|interfaces and embedding|error handling|defer, panic and recover|maps and zero values"),
    rust: def("Rust", "ownership and borrowing|lifetimes|traits and generics|enums and pattern matching|Result and Option|smart pointers"),
    swift: def("Swift", "optionals and unwrapping|structs vs classes|protocols and extensions|closures and capture lists|ARC and memory management|enums with associated values"),
    typescript: def("TypeScript", "type system and generics|union and intersection types|type narrowing and guards|interfaces vs type aliases|utility types|strict mode and null checks"),
    nodejs: def("Node.js", "event loop phases|streams and buffers|modules (CommonJS vs ESM)|Express middleware|async patterns and error handling|clustering and worker threads|process.nextTick vs setImmediate"),
    react: def("React", "hooks rules and useEffect dependencies|state vs props and re-rendering|keys and reconciliation|context and memoization|custom hooks|controlled vs uncontrolled components|stale closures"),
    angular: def("Angular", "components and modules|dependency injection|RxJS observables|change detection|routing and guards|directives and pipes"),
    vue: def("Vue.js", "reactivity system|computed vs watchers|component communication|Composition API|directives|lifecycle hooks"),
    jquery: def("jQuery", "selectors and traversal|event delegation|AJAX methods|effects and chaining|DOM manipulation|$(document).ready behaviour"),
    bootstrap: def("Bootstrap", "grid system and breakpoints|utility classes|components and JS plugins|responsive utilities|forms and customization|flex utilities"),
    w3css: def("W3.CSS", "responsive grid|colors and utilities|containers and panels|navigation components|animations and effects"),
    sass: def("Sass", "variables and nesting|mixins and functions|partials and imports|@extend and placeholders|control directives and maps"),
    mysql: def("MySQL", "storage engines (InnoDB vs MyISAM)|indexes and EXPLAIN|joins and subqueries|transactions and isolation levels|stored procedures and triggers|data types and constraints"),
    postgresql: def("PostgreSQL", "MVCC and vacuum|indexes (B-tree, GIN, GiST)|CTEs and window functions|JSONB|transactions and isolation|constraints and extensions"),
    mongodb: def("MongoDB", "aggregation pipeline|indexing and query performance|schema design (embed vs reference)|replication and sharding|CRUD operators|transactions"),
    django: def("Django", "ORM queries and N+1 problems|MVT architecture|middleware and request cycle|forms and validation|authentication|migrations and models"),
    git: def("Git", "branching and merging|rebase vs merge|reset, revert and reflog|stashing and cherry-pick|resolving conflicts|remotes and workflows"),
    json: def("JSON", "syntax rules and valid values|parse and stringify behaviour|nested structures|JSON vs XML|schema and validation"),
    xml: def("XML", "well-formed vs valid documents|DTD and XSD|namespaces|XPath and XSLT|DOM vs SAX parsing"),
    ajax: def("AJAX", "XMLHttpRequest and fetch|asynchronous callbacks|CORS|JSON handling and errors|ready states and status codes"),
    bash: def("Bash", "pipes and redirection|variables and quoting|loops and conditionals|grep, sed and awk|file permissions|exit codes and scripts"),
    numpy: def("NumPy", "broadcasting rules|indexing and slicing|array reshaping and axes|vectorization|linear algebra functions|views vs copies"),
    pandas: def("Pandas", "indexing (loc vs iloc)|groupby and aggregation|merging and joining|handling missing data|apply vs vectorization|time series"),
    dsa: def("Data Structures and Algorithms", "time and space complexity|trees and graphs|dynamic programming|sorting and searching|hash tables|recursion and backtracking|greedy algorithms|heaps and tries"),
    ml: def("Machine Learning", "bias-variance tradeoff|overfitting and regularization|gradient descent|decision trees and ensembles|evaluation metrics (precision, recall, F1)|clustering|cross-validation"),
    ai: def("Artificial Intelligence", "search and heuristics|knowledge representation|neural network basics|natural language processing|reinforcement learning|ethics in AI"),
    cybersecurity: def("Cyber Security", "encryption and hashing|common web attacks|network security and firewalls|authentication and authorization|social engineering|incident response and risk"),
    statistics: def("Statistics", "probability distributions|hypothesis testing and p-values|confidence intervals|correlation and regression|sampling and bias|Bayes' theorem"),
    excel: def("Excel", "lookup functions (VLOOKUP, XLOOKUP, INDEX-MATCH)|pivot tables|conditional logic formulas|absolute vs relative references|array and dynamic formulas|data validation and charts"),
    aws: def("AWS Cloud", "EC2, S3 and storage classes|IAM policies|VPC and networking|load balancing and auto scaling|serverless (Lambda)|shared responsibility model")
};

// Everything the AI can generate, keyed by what the user types
const AI_SUBJECTS = { ...COURSES, ...W3 };

// Shortcuts people are likely to type
const ALIASES = {
    js: "javascript", ts: "typescript", node: "nodejs", "c++": "cpp",
    "c#": "csharp", postgres: "postgresql", mongo: "mongodb", py: "python",
    ds: "dsa", algorithms: "dsa", security: "cybersecurity", golang: "go"
};

/* ------------------------------------------------------------------ */
/*  Leaderboard                                                        */
/* ------------------------------------------------------------------ */
function ensureCacheDir() {
    if (!fs.existsSync(CACHE_DIR)) {
        fs.mkdirSync(CACHE_DIR, { recursive: true });
    }
}

function loadLeaderboard() {
    ensureCacheDir();
    try {
        const data = fs.readFileSync(LEADERBOARD_FILE, "utf8");
        const rawData = JSON.parse(data);
        const finalData = {};
        for (const id in rawData) {
            if (typeof rawData[id] === "number") {
                finalData[id] = { score: rawData[id], name: id };
            } else {
                finalData[id] = rawData[id];
            }
        }
        return finalData;
    } catch (error) {
        return {};
    }
}

function saveLeaderboard(currentLeaderboard) {
    ensureCacheDir();
    try {
        fs.writeFileSync(
            LEADERBOARD_FILE,
            JSON.stringify(currentLeaderboard, null, 2),
            "utf8"
        );
    } catch (error) {}
}

let leaderboard = loadLeaderboard();

/* ------------------------------------------------------------------ */
/*  AI question generation (axios -> Cerebras REST API)                */
/* ------------------------------------------------------------------ */
const pick = arr => arr[Math.floor(Math.random() * arr.length)];

const QUESTION_STYLES = [
    "a code or output tracing question (include a short snippet in triple backticks) where the answer is not obvious",
    "a calculation-based question that needs several steps",
    "an edge-case or 'what goes wrong' question",
    "a conceptual question that distinguishes two easily confused ideas",
    "an analysis question comparing trade-offs",
    "a 'which statement is FALSE' question with subtle wrong statements"
];

function shuffle(arr) {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}

function parseJsonLoose(text) {
    try {
        return JSON.parse(text);
    } catch {
        const match = text.match(/\{[\s\S]*\}/);
        if (!match) throw new Error("No JSON found in AI response");
        return JSON.parse(match[0]);
    }
}

// Validates the AI output and shuffles options so the answer is not always A or B
function normalizeQuestion(raw) {
    if (!raw?.question || !raw?.option || !raw?.answer) {
        throw new Error("Incomplete question from AI");
    }

    const keys = ["a", "b", "c", "d"];
    const entries = keys
        .filter(k => typeof raw.option[k] === "string" && raw.option[k].trim())
        .map(k => ({ key: k, text: raw.option[k].trim() }));

    if (entries.length < 4) throw new Error("AI returned fewer than 4 options");

    const answerKey = String(raw.answer).trim().toLowerCase();
    if (!entries.some(e => e.key === answerKey)) {
        throw new Error("AI answer does not match any option");
    }

    const shuffled = shuffle(entries);
    const option = {};
    let answer = "";
    shuffled.forEach((entry, i) => {
        const newKey = keys[i];
        option[newKey] = entry.text;
        if (entry.key === answerKey) answer = newKey;
    });

    return { question: raw.question.trim(), option, answer };
}

async function generateHardQuestion(subjectKey) {
    const apiKey = process.env.CEREBRAS_API_KEY;
    if (!apiKey) throw new Error("CEREBRAS_API_KEY is not set in .env");

    const subject = AI_SUBJECTS[subjectKey];
    const focus = pick(subject.topics);
    const style = pick(QUESTION_STYLES);

    const prompt = `Write ONE very hard multiple-choice question for a university-level exam.

Subject: ${subject.label}
Focus topic: ${focus}
Style: ${style}

Rules:
- Difficulty: hard. A student who only skimmed the notes should get it wrong.
- Exactly 4 options (a, b, c, d) and exactly one correct answer.
- All wrong options must be plausible and reflect common mistakes.
- If you include code, put it in triple backticks and make sure the output or behaviour is correct. Double-check any calculation.
- Do not mention the answer or explain it inside the question.
- Random seed for variety: ${Math.floor(Math.random() * 100000)}

Return ONLY this JSON object and nothing else:
{
  "question": "question text",
  "option": { "a": "...", "b": "...", "c": "...", "d": "..." },
  "answer": "a"
}`;

    const { data } = await axios.post(
        CEREBRAS_URL,
        {
            model: CEREBRAS_MODEL,
            messages: [
                {
                    role: "system",
                    content:
                        "You are a strict university examiner who writes difficult, unambiguous multiple-choice questions with exactly one correct answer. You reply with valid JSON only."
                },
                { role: "user", content: prompt }
            ],
            temperature: 0.8,
            max_tokens: 800,
            response_format: { type: "json_object" }
        },
        {
            headers: {
                Authorization: `Bearer ${apiKey}`,
                "Content-Type": "application/json"
            },
            timeout: 30000
        }
    );

    const content = data?.choices?.[0]?.message?.content;
    if (!content) throw new Error("Empty AI response");

    return normalizeQuestion(parseJsonLoose(content));
}

// Tries up to 3 times because the AI occasionally returns bad JSON
async function generateWithRetry(subjectKey, tries = 3) {
    let lastError;
    for (let i = 0; i < tries; i++) {
        try {
            return await generateHardQuestion(subjectKey);
        } catch (err) {
            lastError = err;
            console.error(`Quiz AI attempt ${i + 1} failed:`, err.response?.data || err.message);
        }
    }
    throw lastError;
}

/* ------------------------------------------------------------------ */
/*  Menus                                                              */
/* ------------------------------------------------------------------ */
function getHelpMessage(page) {
    if (page === "main") return panel("Quiz / Guide", [
        "Start: !quiz <subject> [type] [year]", "Example: !quiz chemistry", "Scores: !quiz leaderboard", "",
        "*Subject sample*", ...AVAILABLE_SUBJECTS.slice(0, 10).map(s => "!quiz " + s), "",
        "Exam subjects: !quiz",
        "University courses: !quiz courses",
        "W3Schools topics: !quiz w3",
        "Filters: !quiz help filters",
        "Reply to a question with !A, !B, !C or !D."
    ]);
    if (page === "filters") return panel("Quiz / Filters", [
        "EXAM SUBJECTS ONLY",
        "TYPE     utme · wassce · post-utme",
        "YEAR     Four digits, for example 2010", "",
        "!quiz physics utme", "!quiz biology wassce 2010", "",
        "COURSES AND W3 TOPICS",
        "Add a topic word to focus the question:",
        "!quiz cs250 pointers", "!quiz python decorators", "",
        "Back: !quiz help main"
    ]);
    return panel("Quiz / Guide", ["!quiz help main", "!quiz help filters"]);
}

function coursesMenu() {
    const group = (title, codes) => [
        `*${title}*`,
        ...codes.map(c => `!quiz ${c}  ·  ${COURSES[c].label}`),
        ""
    ];
    const keys = Object.keys(COURSES);
    return panel("Quiz / Courses", [
        ...group("Year 1", keys.filter(k => ["cs130", "cs120", "ma110", "la111", "cs150", "ph110"].includes(k))),
        ...group("Year 2", keys.filter(k => ["ph212", "cs225", "cs250", "cs270", "cs230", "cs235", "ma210", "cs220"].includes(k))),
        ...group("Year 3", keys.filter(k => ["cs361", "cs351", "cs350", "cs301", "cs320", "ma320", "cs345"].includes(k))),
        ...group("Year 4", keys.filter(k => ["cs473", "cs445", "cs480", "mg411", "cs422", "cs432", "cs400", "cs453", "cs471", "cs460"].includes(k))),
        "Optional topic: !quiz cs250 pointers"
    ]);
}

function w3Menu() {
    return panel("Quiz / W3Schools", [
        ...Object.keys(W3).map(k => `!quiz ${k}  ·  ${W3[k].label}`),
        "",
        "Shortcuts: js, ts, node, c++, c#, py",
        "Optional topic: !quiz python decorators"
    ]);
}

function mainMenu() {
    return panel("Quiz / Subjects", [
        "*Exam subjects (ALOC)*",
        AVAILABLE_SUBJECTS.map(s => `• ${s}`).join("\n"), "",
        "*More*",
        "!quiz courses  ·  all university courses",
        "!quiz w3  ·  all W3Schools topics", "",
        "!quiz <subject> [type] [year]",
        "Example: !quiz chemistry utme 2010",
        "Guide: !quiz help"
    ]);
}

/* ------------------------------------------------------------------ */
/*  Command                                                            */
/* ------------------------------------------------------------------ */
export default {
    config: {
        name: "quiz",
        description:
            "Quiz game: ALOC exam subjects, university CS courses and W3Schools topics (hard AI questions).",
        usage: "quiz <subject> [type|topic] [year] | quiz courses | quiz w3 | quiz leaderboard",
        aliase: ["trivia", "game"],
        role: 0,
        category: "games"
    },

    async onRun({ sock, args, message, threadID, event, senderID }) {
        try {
            let commandArg = args[0] ? args[0].toLowerCase() : null;
            if (commandArg && ALIASES[commandArg]) commandArg = ALIASES[commandArg];

            if (commandArg === "leaderboard") {
                const scores = Object.values(leaderboard)
                    .sort((a, b) => b.score - a.score)
                    .slice(0, 30);

                if (scores.length === 0) {
                    return await sock.sendMessage(threadID, {
                        text: panel("Quiz / Rankings", ["No scores recorded yet.", "Start: !quiz"])
                    });
                }

                const leaderboardText = scores
                    .map((entry, index) => {
                        const name = entry.name.substring(0, 20);
                        return `#${index + 1} | ${name}: ${entry.score} points`;
                    })
                    .join("\n");

                return await sock.sendMessage(threadID, {
                    text: panel("Quiz / Rankings", [leaderboardText, "", `YOUR SCORE ${leaderboard[senderID]?.score || 0}`])
                });
            }

            if (commandArg === "help") {
                const helpPage = args[1] ? args[1].toLowerCase() : "main";
                return await sock.sendMessage(threadID, { text: getHelpMessage(helpPage) });
            }

            if (commandArg === "courses") {
                return await sock.sendMessage(threadID, { text: coursesMenu() });
            }

            if (commandArg === "w3" || commandArg === "w3schools") {
                return await sock.sendMessage(threadID, { text: w3Menu() });
            }

            if (!commandArg) {
                return await sock.sendMessage(threadID, { text: mainMenu() });
            }

            const subject = commandArg;
            const isAiSubject = Object.prototype.hasOwnProperty.call(AI_SUBJECTS, subject);

            if (!isAiSubject && !AVAILABLE_SUBJECTS.includes(subject)) {
                return await sock.sendMessage(threadID, {
                    text: `Subject "${subject}" is not valid. Use !quiz, !quiz courses or !quiz w3 to see what's available.`
                });
            }

            let questionData = null;
            let apiSubject = "";
            let type = null;
            let year = null;

            if (isAiSubject) {
                // Optional topic words, e.g. "!quiz cs250 pointers"
                const topicHint = args.slice(1).join(" ").trim();
                if (topicHint) {
                    AI_SUBJECTS[subject] = {
                        ...AI_SUBJECTS[subject],
                        topics: [topicHint]
                    };
                }

                await sock.sendMessage(threadID, {
                    text: `🤖 Preparing a hard ${AI_SUBJECTS[subject].label} question...`
                });

                try {
                    questionData = await generateWithRetry(subject);
                } catch (aiError) {
                    return await sock.sendMessage(threadID, {
                        text: "❌ Couldn't generate a question right now. Check CEREBRAS_API_KEY in .env and try again."
                    });
                } finally {
                    // Restore the topic list if a custom topic was used
                    if (topicHint) {
                        AI_SUBJECTS[subject] =
                            COURSES[subject] || W3[subject];
                    }
                }
                apiSubject = AI_SUBJECTS[subject].label;
            } else {
                if (args.length > 1) {
                    if (!isNaN(parseInt(args[1])) && args[1].length === 4) {
                        year = args[1];
                    } else {
                        type = args[1].toLowerCase();
                    }
                }
                if (args.length > 2) {
                    if (!year && !isNaN(parseInt(args[2])) && args[2].length === 4) {
                        year = args[2];
                    } else if (!type) {
                        type = args[2].toLowerCase();
                    }
                }

                const params = { subject };
                if (type) params.type = type;
                if (year) params.year = year;

                const { data: apiResponseRaw } = await axios.get(BASE_QUESTION_URL, {
                    params,
                    headers: {
                        AccessToken: ACCESS_TOKEN,
                        Accept: "application/json",
                        "Content-Type": "application/json"
                    }
                });
                questionData = apiResponseRaw.data || null;
                apiSubject = apiResponseRaw.subject?.toUpperCase() || subject.toUpperCase();
            }

            if (!questionData || !questionData.question) {
                return await sock.sendMessage(threadID, {
                    text: "No questions found for the selected subject/parameters. Try a different type or year."
                });
            }

            const questionText = questionData.question;
            const optionsObject = questionData.option;
            const correctAnswerKey = questionData.answer.toUpperCase();

            const optionsKeys = ["A", "B", "C", "D", "E"];
            const options = [];
            let correctText = "";

            for (const key of optionsKeys) {
                const optionValue = optionsObject[key.toLowerCase()];
                if (optionValue) {
                    options.push(optionValue);
                    if (key === correctAnswerKey) correctText = optionValue;
                }
            }

            if (!correctText) {
                throw new Error("Invalid answer mapping from API response.");
            }

            const info = `Subject: ${apiSubject}${
                type ? ` | Type: ${type.toUpperCase()}` : ""
            }${year ? ` | Year: ${year}` : ""}${isAiSubject ? " | Level: HARD" : ""}`;

            const questionFormatted = panel("Quiz / Question", [
                info, "", questionText, "",
                ...options.map((opt, i) => `${String.fromCharCode(65 + i)}. ${opt}`), "",
                "Reply to this question with " + options.map((_, i) => "!" + String.fromCharCode(65 + i)).join(", ") + "."
            ], "Josh System · Study console");

            const sentMessage = await sock.sendMessage(threadID, {
                text: questionFormatted
            });

            global.client.replies.set(sentMessage.key.id, {
                id: sentMessage.key.id,
                commandName: this.config.name,
                correctAnswerKey,
                correctAnswerText: correctText,
                options
            });
        } catch (error) {
            console.error("Quiz Data Fetch Error:", error);
            let errorText = "An error occurred while fetching quiz data.";

            if (error.response?.status === 401) {
                errorText =
                    "❌ Unauthorized: Please ensure ALOC_ACCESS_TOKEN is set correctly in your .env.";
            }

            await sock.sendMessage(threadID, { text: errorText });
        }
    },

    async onReply({ sock, event, data, threadID, senderID, args }) {
        const sender = senderID || threadID;
        const { correctAnswerKey, correctAnswerText } = data;

        const replyAnswer = (
            typeof args === "string" ? args.split(" ")[0] : args
        ).toUpperCase();

        const currentData = leaderboard[sender] || {
            score: 0,
            name: event.pushName || sender
        };

        if (replyAnswer === correctAnswerKey) {
            currentData.score += 1;
            currentData.name = event.pushName || currentData.name;
            leaderboard[sender] = currentData;

            await sock.sendMessage(threadID, {
                text: panel("Quiz / Result", ["RESULT   CORRECT", `ANSWER   ${correctAnswerKey} · ${correctAnswerText}`, `SCORE    ${currentData.score}`])
            });
        } else if (["A", "B", "C", "D", "E"].includes(replyAnswer)) {
            currentData.name = event.pushName || currentData.name;
            leaderboard[sender] = currentData;

            await sock.sendMessage(threadID, {
                text: panel("Quiz / Result", ["RESULT   INCORRECT", `ANSWER   ${correctAnswerKey} · ${correctAnswerText}`, `SCORE    ${currentData.score}`])
            });
        } else {
            return await sock.sendMessage(threadID, {
                text: "Invalid answer. Please reply with !A, !B, !C or !D."
            });
        }

        saveLeaderboard(leaderboard);
    }
};
