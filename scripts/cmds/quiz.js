import { panel } from "../../utils/menu.js";
import axios from "axios";
import fs from "fs";
import path from "path";

console.log("[quiz] v3 loaded");

const ALOC_TOKEN = process.env.ALOC_ACCESS_TOKEN || "";
const ALOC_URL = "https://questions.aloc.com.ng/api/v2/q";
const SDASH_TOKEN = process.env.SDASH_ACCESS_TOKEN || "";
const SDASH_URL = "https://sdashapi.com/api/v1/q";

const CACHE_DIR = path.join(process.cwd(), "cache");
const LEADERBOARD_FILE = path.join(CACHE_DIR, "leaderboard.json");

const MAX_QUESTIONS_PER_SESSION = 100; // protects the free services
const NEXT_DELAY_MS = 1500;

const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

/* ------------------------------------------------------------------ */
/*  Free AI providers (no paid key needed)                             */
/*  Optional .env overrides: AI_API_URL / AI_API_KEY / AI_MODEL        */
/*  and POLLINATIONS_API_KEY                                           */
/* ------------------------------------------------------------------ */
function getProviders() {
    const list = [];
    if (process.env.AI_API_URL) {
        list.push({
            name: "custom",
            url: process.env.AI_API_URL,
            model: process.env.AI_MODEL || "gpt-4o-mini",
            key: process.env.AI_API_KEY
        });
    }
    list.push({
        name: "pollinations",
        url: "https://text.pollinations.ai/openai",
        model: "openai",
        key: process.env.POLLINATIONS_API_KEY
    });
    list.push({
        name: "pollinations-gen",
        url: "https://gen.pollinations.ai/v1/chat/completions",
        model: "openai",
        key: process.env.POLLINATIONS_API_KEY
    });
    return list;
}

const def = (label, topics) => ({
    label,
    topics: topics.split("|").map(t => t.trim())
});

/* ------------------------------------------------------------------ */
/*  Exam subjects (ALOC / Sdash first, AI as the safety net)           */
/* ------------------------------------------------------------------ */
const EXAM_SUBJECTS = {
    english: def("English Language", "grammar and sentence structure|vocabulary, synonyms and antonyms|lexis and structure|comprehension|oral English|figures of speech"),
    mathematics: def("Mathematics", "algebra and equations|geometry and mensuration|trigonometry|statistics and probability|number bases and indices|calculus basics"),
    commerce: def("Commerce", "trade and distribution|banking and insurance|business documents|advertising and marketing|transport and warehousing|business organisations"),
    accounting: def("Principles of Accounts", "ledgers and trial balance|final accounts|bank reconciliation|depreciation|partnership accounts|control accounts"),
    biology: def("Biology", "cell biology|genetics and heredity|ecology|human physiology|plant biology|classification and evolution"),
    physics: def("Physics", "mechanics and motion|heat and thermodynamics|waves and optics|electricity and magnetism|atomic and nuclear physics|measurements"),
    chemistry: def("Chemistry", "atomic structure and bonding|stoichiometry and the mole concept|acids, bases and salts|electrochemistry|organic chemistry|rates and equilibrium"),
    englishlit: def("Literature in English", "prose, drama and poetry terms|literary devices|plot and character|themes in set texts|figures of speech"),
    government: def("Government", "constitution and democracy|arms of government|political ideologies|elections and parties|international organisations|citizenship"),
    crk: def("Christian Religious Knowledge", "Old Testament narratives|the life and teachings of Jesus|the early church|Christian living and ethics|parables and miracles"),
    geography: def("Geography", "map reading and scale|climate and weather|landforms and rocks|population and settlement|agriculture and industry|vegetation and soils"),
    economics: def("Economics", "demand and supply|national income|money and banking|public finance|production and cost|international trade"),
    irk: def("Islamic Religious Knowledge", "the Quran and its teachings|the Prophet's life|pillars of Islam|Islamic law and ethics|early Islamic history"),
    civiledu: def("Civic Education", "citizenship and rights|democracy and the rule of law|national values|duties and responsibilities|the constitution|public service"),
    insurance: def("Insurance", "principles of insurance|types of insurance|claims and premiums|reinsurance|risk management"),
    currentaffairs: def("Current Affairs", "African politics and organisations|world organisations (UN, AU)|science and technology news|economy and development|sports and culture"),
    history: def("History", "pre-colonial Africa|colonial rule and independence|world wars|African nationalism|empires and kingdoms|post-independence history")
};

const AVAILABLE_SUBJECTS = Object.keys(EXAM_SUBJECTS);

/* ------------------------------------------------------------------ */
/*  University courses                                                 */
/* ------------------------------------------------------------------ */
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

/* ------------------------------------------------------------------ */
/*  W3Schools topics                                                   */
/* ------------------------------------------------------------------ */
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

// Courses and W3 topics together (AI-generated, hard)
const AI_SUBJECTS = { ...COURSES, ...W3 };

const ALIASES = {
    js: "javascript", ts: "typescript", node: "nodejs", "c++": "cpp",
    "c#": "csharp", postgres: "postgresql", mongo: "mongodb", py: "python",
    ds: "dsa", algorithms: "dsa", security: "cybersecurity", golang: "go"
};

const STOP_WORDS = ["stop", "end", "close", "exit", "quit"];

// Open Trivia DB categories used only as a last-resort fallback
// 17 = Science & Nature, 18 = Computers, 19 = Mathematics
const TRIVIA_CATEGORY = {
    ma110: 19, ma210: 19, ma320: 19, statistics: 19, cs351: 19,
    ph110: 17, ph212: 17
};

const labelOf = key => (AI_SUBJECTS[key] || EXAM_SUBJECTS[key]).label;

/* ------------------------------------------------------------------ */
/*  Leaderboard (all-time) and quiz sessions (per chat)                */
/* ------------------------------------------------------------------ */
function ensureCacheDir() {
    if (!fs.existsSync(CACHE_DIR)) {
        fs.mkdirSync(CACHE_DIR, { recursive: true });
    }
}

function loadLeaderboard() {
    ensureCacheDir();
    try {
        const rawData = JSON.parse(fs.readFileSync(LEADERBOARD_FILE, "utf8"));
        const finalData = {};
        for (const id in rawData) {
            finalData[id] =
                typeof rawData[id] === "number"
                    ? { score: rawData[id], name: id }
                    : rawData[id];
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

const sessions = new Map(); // chat id -> running quiz
const questions = new Map(); // message id -> question state

function pruneOld() {
    const cutoff = Date.now() - 6 * 3600 * 1000;
    for (const [id, s] of sessions) {
        if (s.startedAt < cutoff) sessions.delete(id);
    }
    for (const [id, q] of questions) {
        if (q.createdAt < cutoff) {
            questions.delete(id);
            try { global.client.replies.delete(id); } catch (e) {}
        }
    }
}

/* ------------------------------------------------------------------ */
/*  Question sources                                                   */
/* ------------------------------------------------------------------ */
const pick = arr => arr[Math.floor(Math.random() * arr.length)];

function shuffle(arr) {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}

function cleanText(s) {
    return String(s ?? "")
        .replace(/<br\s*\/?>/gi, "\n")
        .replace(/<[^>]*>/g, "")
        .replace(/&nbsp;/g, " ")
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .trim();
}

// ---- ALOC / Sdash (past questions) ----
function normalizeApiQuestion(raw, source) {
    let q = raw;
    if (Array.isArray(q)) q = q[0];
    if (!q?.question || !q.option || !q.answer) {
        throw new Error("Unexpected response shape");
    }

    const option = {};
    for (const key of ["a", "b", "c", "d", "e"]) {
        const value = q.option[key] ?? q.option[key.toUpperCase()];
        if (value) option[key] = cleanText(value);
    }

    const answer = String(q.answer).trim().toLowerCase();
    if (Object.keys(option).length < 2 || !option[answer]) {
        throw new Error("Answer does not match the options");
    }

    return { question: cleanText(q.question), option, answer, source };
}

async function fetchFromApi(url, token, params, source) {
    const { data } = await axios.get(url, {
        params,
        headers: { AccessToken: token, Accept: "application/json" },
        timeout: 20000
    });
    return normalizeApiQuestion(data?.data, source);
}

// ---- AI (free providers) ----
function parseJsonLoose(text) {
    try {
        return JSON.parse(text);
    } catch (_e) {
        const match = text.match(/\{[\s\S]*\}/);
        if (!match) throw new Error("No JSON found in AI response");
        return JSON.parse(match[0]);
    }
}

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
        option[keys[i]] = entry.text;
        if (entry.key === answerKey) answer = keys[i];
    });

    return { question: String(raw.question).trim(), option, answer, source: "ai" };
}

const QUESTION_STYLES = [
    "a code or output tracing question (include a short snippet in triple backticks) where the answer is not obvious",
    "a calculation-based question that needs several steps",
    "an edge-case or 'what goes wrong' question",
    "a conceptual question that distinguishes two easily confused ideas",
    "an analysis question comparing trade-offs",
    "a 'which statement is FALSE' question with subtle wrong statements"
];

const EXAM_STYLES = [
    "a straightforward recall question",
    "a short calculation or application question",
    "a question that tests understanding of a definition",
    "a 'which of the following is NOT' question",
    "a question about cause and effect"
];

function buildPrompt(subject, focus, examMode) {
    const intro = examMode
        ? "Write ONE multiple-choice question in the style of secondary-school final exams (WASSCE / UTME / ECZ), moderately hard."
        : "Write ONE very hard multiple-choice question for a university-level exam.";
    const style = pick(examMode ? EXAM_STYLES : QUESTION_STYLES);
    const difficulty = examMode
        ? "- Difficulty: moderately hard, clear and fair, with one answer that is definitely correct."
        : "- Difficulty: hard. A student who only skimmed the notes should get it wrong.";

    return `${intro}

Subject: ${subject.label}
Focus topic: ${focus}
Style: ${style}

Rules:
${difficulty}
- Exactly 4 options (a, b, c, d) and exactly one correct answer.
- All wrong options must be plausible and reflect common mistakes.
- If you include code, put it in triple backticks and make sure the output or behaviour is correct. Double-check any calculation.
- Do not mention the answer or explain it inside the question.
- Random seed for variety: ${Math.floor(Math.random() * 100000)}

Return ONLY this JSON object and nothing else (no markdown fences, no commentary):
{
  "question": "question text",
  "option": { "a": "...", "b": "...", "c": "...", "d": "..." },
  "answer": "a"
}`;
}

async function callProvider(provider, prompt) {
    const headers = { "Content-Type": "application/json" };
    if (provider.key) headers.Authorization = `Bearer ${provider.key}`;

    const { data } = await axios.post(
        provider.url,
        {
            model: provider.model,
            messages: [
                {
                    role: "system",
                    content:
                        "You are a strict examiner who writes clear multiple-choice questions with exactly one correct answer. You reply with a single valid JSON object only."
                },
                { role: "user", content: prompt }
            ],
            temperature: 0.8,
            seed: Math.floor(Math.random() * 1000000)
        },
        { headers, timeout: 45000 }
    );

    const content =
        typeof data === "string" ? data : data?.choices?.[0]?.message?.content;
    if (!content) throw new Error("Empty AI response");

    return normalizeQuestion(parseJsonLoose(content));
}

// ---- Open Trivia DB (last resort for courses and W3 topics) ----
async function fetchTriviaFallback(subjectKey) {
    const category = TRIVIA_CATEGORY[subjectKey] || 18;
    const { data } = await axios.get("https://opentdb.com/api.php", {
        params: {
            amount: 1,
            category,
            difficulty: "hard",
            type: "multiple",
            encode: "url3986"
        },
        timeout: 10000
    });

    if (data?.response_code !== 0 || !data.results?.length) {
        throw new Error("No trivia available");
    }

    const r = data.results[0];
    const dec = s => decodeURIComponent(s);
    const correct = dec(r.correct_answer);
    const all = shuffle([correct, ...r.incorrect_answers.map(dec)]);

    const keys = ["a", "b", "c", "d"];
    const option = {};
    let answer = "";
    all.slice(0, 4).forEach((text, i) => {
        option[keys[i]] = text;
        if (text === correct) answer = keys[i];
    });

    return { question: dec(r.question), option, answer, source: "trivia" };
}

async function generateQuestion(subjectKey, topicHint) {
    const examMode = has(EXAM_SUBJECTS, subjectKey);
    const subject = examMode ? EXAM_SUBJECTS[subjectKey] : AI_SUBJECTS[subjectKey];
    const providers = getProviders();

    for (let round = 0; round < 2; round++) {
        if (round > 0) await sleep(3000);
        for (const provider of providers) {
            try {
                const focus = topicHint || pick(subject.topics);
                return await callProvider(provider, buildPrompt(subject, focus, examMode));
            } catch (err) {
                console.error(
                    `[quiz] AI (${provider.name}) failed:`,
                    err.response?.status || "",
                    err.response?.data?.error || err.message
                );
            }
        }
    }

    if (!examMode) return await fetchTriviaFallback(subjectKey);
    throw new Error("No question source worked");
}

// Exam subjects: ALOC, then Sdash, then AI
async function getExamQuestion(subject, type, year) {
    const params = { subject };
    if (type) params.type = type;
    if (year) params.year = year;

    if (ALOC_TOKEN) {
        try {
            return await fetchFromApi(ALOC_URL, ALOC_TOKEN, params, "aloc");
        } catch (err) {
            console.error(
                "[quiz] ALOC failed:",
                err.response?.status || "",
                err.response?.data?.message || err.message
            );
        }
    } else {
        console.log("[quiz] ALOC_ACCESS_TOKEN is empty, skipping ALOC");
    }

    if (SDASH_TOKEN) {
        try {
            return await fetchFromApi(SDASH_URL, SDASH_TOKEN, params, "sdash");
        } catch (err) {
            console.error(
                "[quiz] Sdash failed:",
                err.response?.status || "",
                err.response?.data?.message || err.message
            );
        }
    }

    return await generateQuestion(subject, "");
}

function fetchNext(session) {
    return has(AI_SUBJECTS, session.subject)
        ? generateQuestion(session.subject, session.topic)
        : getExamQuestion(session.subject, session.type, session.year);
}

/* ------------------------------------------------------------------ */
/*  Menus                                                              */
/* ------------------------------------------------------------------ */
function getHelpMessage(page) {
    if (page === "main") return panel("Quiz / Guide", [
        "Start: !quiz <subject> [type] [year]", "Example: !quiz chemistry",
        "The quiz keeps sending questions after each answer.",
        "Stop it with: !quiz stop",
        "Scores: !quiz leaderboard", "",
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
        "Add a topic word to focus the questions:",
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
    return panel("Quiz / Courses", [
        ...group("Year 1", ["cs130", "cs120", "ma110", "la111", "cs150", "ph110"]),
        ...group("Year 2", ["ph212", "cs225", "cs250", "cs270", "cs230", "cs235", "ma210", "cs220"]),
        ...group("Year 3", ["cs361", "cs351", "cs350", "cs301", "cs320", "ma320", "cs345"]),
        ...group("Year 4", ["cs473", "cs445", "cs480", "mg411", "cs422", "cs432", "cs400", "cs453", "cs471", "cs460"]),
        "Optional topic: !quiz cs250 pointers",
        "Stop a running quiz: !quiz stop"
    ]);
}

function w3Menu() {
    return panel("Quiz / W3Schools", [
        ...Object.keys(W3).map(k => `!quiz ${k}  ·  ${W3[k].label}`),
        "",
        "Shortcuts: js, ts, node, c++, c#, py",
        "Optional topic: !quiz python decorators",
        "Stop a running quiz: !quiz stop"
    ]);
}

function mainMenu() {
    return panel("Quiz / Subjects", [
        "*Exam subjects*",
        AVAILABLE_SUBJECTS.map(s => `• ${s}`).join("\n"), "",
        "*More*",
        "!quiz courses  ·  all university courses",
        "!quiz w3  ·  all W3Schools topics", "",
        "!quiz <subject> [type] [year]",
        "Example: !quiz chemistry utme 2010",
        "Questions keep coming until you send: !quiz stop",
        "Guide: !quiz help"
    ]);
}

/* ------------------------------------------------------------------ */
/*  Sending questions and ending quizzes                               */
/* ------------------------------------------------------------------ */
async function postQuestion(sock, threadID, session, qd) {
    session.count++;

    const options = [];
    let correctKey = "";
    let correctText = "";
    for (const key of ["a", "b", "c", "d", "e"]) {
        if (qd.option[key]) {
            options.push(qd.option[key]);
            if (key === qd.answer) {
                correctKey = key.toUpperCase();
                correctText = qd.option[key];
            }
        }
    }
    if (!correctKey) throw new Error("Invalid answer mapping");

    const isAi = has(AI_SUBJECTS, session.subject);
    let tag = "";
    if (qd.source === "trivia") tag = " | General trivia (hard)";
    else if (qd.source === "ai") tag = isAi ? " | Level: HARD" : " | AI-generated";

    const info =
        `Subject: ${labelOf(session.subject)}` +
        (session.type ? ` | Type: ${session.type.toUpperCase()}` : "") +
        (session.year ? ` | Year: ${session.year}` : "") +
        tag +
        ` | Q${session.count}`;

    const text = panel("Quiz / Question", [
        info, "", qd.question, "",
        ...options.map((opt, i) => `${String.fromCharCode(65 + i)}. ${opt}`), "",
        "Reply to this question with " +
            options.map((_, i) => "!" + String.fromCharCode(65 + i)).join(", ") + ".",
        "Stop the quiz: !quiz stop"
    ], "Josh System · Study console");

    const sent = await sock.sendMessage(threadID, { text });
    const id = sent.key.id;
    session.lastId = id;

    questions.set(id, {
        id,
        threadID,
        correctAnswerKey: correctKey,
        correctAnswerText: correctText,
        optionCount: options.length,
        answered: false,
        createdAt: Date.now()
    });

    global.client.replies.set(id, {
        id,
        commandName: "quiz",
        correctAnswerKey: correctKey,
        correctAnswerText: correctText,
        options
    });
}

function summaryPanel(session, title = "Quiz / Finished") {
    const players = Object.values(session.scores)
        .sort((a, b) => b.correct - a.correct || a.total - b.total)
        .slice(0, 5);

    const lines = [
        `SUBJECT    ${labelOf(session.subject)}`,
        `QUESTIONS  ${session.count}`,
        `ANSWERED   ${session.answered}`,
        `CORRECT    ${session.correct}`
    ];
    if (players.length) {
        lines.push("", "*Players*");
        players.forEach((p, i) =>
            lines.push(`#${i + 1} ${String(p.name).substring(0, 20)}: ${p.correct}/${p.total}`)
        );
    }
    lines.push("", "Start again: !quiz <subject>");
    return panel(title, lines);
}

/* ------------------------------------------------------------------ */
/*  Command                                                            */
/* ------------------------------------------------------------------ */
export default {
    config: {
        name: "quiz",
        description:
            "Quiz game: exam subjects, university CS courses and W3Schools topics. Keeps asking until you stop it.",
        usage: "quiz <subject> [type|topic] [year] | quiz stop | quiz courses | quiz w3 | quiz leaderboard",
        aliase: ["trivia", "game"],
        role: 0,
        category: "games"
    },

    async onRun({ sock, args, message, threadID, event, senderID }) {
        try {
            let commandArg = args[0] ? args[0].toLowerCase() : null;
            if (commandArg && ALIASES[commandArg]) commandArg = ALIASES[commandArg];

            if (commandArg && STOP_WORDS.includes(commandArg)) {
                const session = sessions.get(threadID);
                if (!session) {
                    return await sock.sendMessage(threadID, {
                        text: "No quiz is running here. Start one with !quiz <subject>."
                    });
                }
                sessions.delete(threadID);
                return await sock.sendMessage(threadID, { text: summaryPanel(session) });
            }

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
                    .map((entry, index) =>
                        `#${index + 1} | ${String(entry.name).substring(0, 20)}: ${entry.score} points`
                    )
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
            const isAi = has(AI_SUBJECTS, subject);
            const isExam = has(EXAM_SUBJECTS, subject);

            if (!isAi && !isExam) {
                return await sock.sendMessage(threadID, {
                    text: `Subject "${subject}" is not valid. Use !quiz, !quiz courses or !quiz w3 to see what's available.`
                });
            }

            let type = null;
            let year = null;
            let topic = "";

            if (isAi) {
                topic = args.slice(1).join(" ").trim();
            } else {
                if (args.length > 1) {
                    if (!isNaN(parseInt(args[1])) && args[1].length === 4) year = args[1];
                    else type = args[1].toLowerCase();
                }
                if (args.length > 2) {
                    if (!year && !isNaN(parseInt(args[2])) && args[2].length === 4) year = args[2];
                    else if (!type) type = args[2].toLowerCase();
                }
            }

            pruneOld();
            const hadSession = sessions.has(threadID);
            sessions.delete(threadID);

            await sock.sendMessage(threadID, {
                text:
                    (hadSession ? "🔄 Restarting the quiz here.\n" : "") +
                    `🤖 Starting a ${labelOf(subject)} quiz. Questions keep coming after each answer. Send !quiz stop to finish.`
            });

            const session = {
                subject, type, year, topic,
                count: 0, answered: 0, correct: 0,
                scores: {}, lastId: null, startedAt: Date.now()
            };

            let first;
            try {
                first = await fetchNext(session);
            } catch (genError) {
                console.error("[quiz] could not get a first question:", genError.message);
                return await sock.sendMessage(threadID, {
                    text: "❌ Couldn't get a question right now. The free question services may be busy. Try again in a minute."
                });
            }

            sessions.set(threadID, session);
            await postQuestion(sock, threadID, session, first);
        } catch (error) {
            console.error("[quiz] error:", error);
            await sock.sendMessage(threadID, {
                text: "An error occurred while starting the quiz."
            });
        }
    },

    async onReply({ sock, event, data, threadID, senderID, args }) {
        const chatId = threadID || event.key.remoteJid;
        const sender = senderID || chatId;

        const state = questions.get(data.id);
        if (!state) {
            return await sock.sendMessage(chatId, {
                text: "That question has expired. Start a new quiz with !quiz <subject>."
            });
        }
        if (state.answered) {
            return await sock.sendMessage(chatId, {
                text: "That question is already closed. Answer the newest question, or send !quiz stop."
            });
        }

        const raw = Array.isArray(args)
            ? args[0]
            : String(args || "").trim().split(/\s+/)[0];
        const replyAnswer = String(raw || "").replace(/^!/, "").toUpperCase();
        const letters = ["A", "B", "C", "D", "E"].slice(0, state.optionCount);

        if (!letters.includes(replyAnswer)) {
            return await sock.sendMessage(chatId, {
                text: `Invalid answer. Please reply with ${letters.map(l => "!" + l).join(", ")}.`
            });
        }

        state.answered = true;

        const isCorrect = replyAnswer === state.correctAnswerKey;
        const name = event.pushName || sender;

        const entry = leaderboard[sender] || { score: 0, name };
        entry.name = event.pushName || entry.name;
        if (isCorrect) entry.score += 1;
        leaderboard[sender] = entry;
        saveLeaderboard(leaderboard);

        const session = sessions.get(chatId);
        if (session) {
            session.answered++;
            if (isCorrect) session.correct++;
            const player = session.scores[sender] || { name, correct: 0, total: 0 };
            player.name = name;
            player.total++;
            if (isCorrect) player.correct++;
            session.scores[sender] = player;
        }

        await sock.sendMessage(chatId, {
            text: panel("Quiz / Result", [
                `RESULT   ${isCorrect ? "CORRECT" : "INCORRECT"}`,
                `ANSWER   ${state.correctAnswerKey} · ${state.correctAnswerText}`,
                `SCORE    ${entry.score}`,
                session ? "Next question coming... (!quiz stop to finish)" : "Start a new quiz: !quiz <subject>"
            ])
        });

        // Continue the quiz
        if (!session || session.lastId !== state.id) return;

        if (session.count >= MAX_QUESTIONS_PER_SESSION) {
            sessions.delete(chatId);
            return await sock.sendMessage(chatId, {
                text: summaryPanel(session, "Quiz / Finished (limit reached)")
            });
        }

        await sleep(NEXT_DELAY_MS);
        if (sessions.get(chatId) !== session) return; // stopped meanwhile

        try {
            const next = await fetchNext(session);
            if (sessions.get(chatId) !== session) return;
            await postQuestion(sock, chatId, session, next);
        } catch (error) {
            console.error("[quiz] could not get the next question:", error.message);
            sessions.delete(chatId);
            await sock.sendMessage(chatId, {
                text: "❌ Couldn't get the next question, so the quiz has ended.\n\n" + summaryPanel(session)
            });
        }
    }
};
