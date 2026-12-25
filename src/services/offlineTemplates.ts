import type { AssistantMode, CandidateProfile } from "../types";

/**
 * Built-in answers used when no AI model is available (no API key, or local-only mode).
 *
 * Two rules keep these trustworthy:
 *  - a topic matches on whole words only, and no match gives an outline, never a guess;
 *  - anything about the candidate comes from their profile. Missing facts become
 *    [placeholders] for them to fill in, never invented achievements.
 */
interface TopicTemplate {
  id: string;
  pattern: RegExp;
  lines: string[];
}

// Order matters: the first match wins, so specific topics come before broad ones.
const TOPICS: TopicTemplate[] = [
  {
    id: "binary-tree",
    pattern: /\bbinary (search )?trees?\b|\bbst\b|\btree traversals?\b/i,
    lines: [
      "⭐ **Binary Tree & Binary Search Tree (BST) — Core Concepts:**",
      "",
      "• **Definition:** A hierarchical tree structure where each node has at most two children (`left` and `right`). In a **BST**, all nodes in the left subtree have values `< root`, and all in the right subtree have values `> root`.",
      "• **Traversals:**",
      "  - **In-Order (Left, Root, Right):** Visits BST nodes in strictly sorted ascending order.",
      "  - **Pre-Order (Root, Left, Right):** Ideal for cloning or serializing tree structure.",
      "  - **Post-Order (Left, Right, Root):** Bottom-up evaluation, ideal for deletion or height calculation.",
      "  - **Level-Order (BFS):** Uses a FIFO queue to visit nodes level-by-level.",
      "• **Time Complexity:** Average search/insert/delete is `O(log N)` for balanced trees (AVL/Red-Black); degenerates to `O(N)` for skewed trees.",
      "• **Space Complexity:** `O(H)` where `H` is tree height (recursion stack frames)."
    ]
  },
  {
    id: "linked-list",
    pattern: /\blinked[- ]lists?\b/i,
    lines: [
      "⭐ **Linked List — Architecture & Key Operations:**",
      "",
      "• **Structure:** Linear collection of nodes where each node contains data and a reference (`next` pointer, and `prev` in doubly linked lists).",
      "• **Reversal Algorithm (3 Pointers):**",
      "  - Maintain `prev = null`, `curr = head`, `next = null`.",
      "  - Loop: `next = curr.next; curr.next = prev; prev = curr; curr = next;`.",
      "  - **Complexity:** `O(N)` time complexity, `O(1)` space complexity.",
      "• **Cycle Detection (Floyd's Tortoise & Hare):**",
      "  - Fast pointer advances 2 steps while slow pointer advances 1 step. If they meet, a cycle exists.",
      "• **Trade-offs vs Array:** Linked lists allow `O(1)` prepend/insert given a pointer, but lack random access (`O(N)` lookup) and have poor CPU cache locality."
    ]
  },
  {
    id: "hash-map",
    pattern: /\bhash ?(map|table)s?\b|\bhash collisions?\b/i,
    lines: [
      "⭐ **Hash Map & Hash Table Internals:**",
      "",
      "• **Core Mechanism:** Maps keys to bucket array indices using a hash function: `index = hash(key) % array_capacity`.",
      "• **Collision Resolution Strategies:**",
      "  - **Separate Chaining:** Each bucket holds a linked list (or balanced BST like Red-Black tree in Java 8+ when bucket size > 8).",
      "  - **Open Addressing (Linear/Quadratic Probing):** Searches for the next open slot directly in the array upon collision.",
      "• **Time Complexity:** Average `O(1)` for search, insert, and delete; worst-case `O(N)` when all keys collide into a single bucket.",
      "• **Load Factor & Rehashing:** When entries / capacity exceeds threshold (typically 0.75), capacity doubles and all keys are rehashed."
    ]
  },
  {
    id: "two-sum",
    pattern: /\btwo[- ]sum\b/i,
    lines: [
      "⭐ **Two Sum — Optimal Algorithm:**",
      "",
      "• **Problem:** Find indices of two numbers that add up to a target value.",
      "• **Optimal Approach (One-Pass Hash Map):**",
      "  - Iterate through array while checking if `target - num` exists in the hash map.",
      "  - If found, return `[map.get(target - num), currentIndex]`.",
      "  - Otherwise, insert `num -> currentIndex` into the map.",
      "• **Complexity:** **`O(N)` Time Complexity** (single pass) • **`O(N)` Space Complexity** (hash map storage)."
    ]
  },
  {
    id: "binary-search",
    pattern: /\bbinary search\b/i,
    lines: [
      "⭐ **Binary Search — Principles & Complexity:**",
      "",
      "• **Prerequisite:** Input array must be sorted in ascending or monotonic order.",
      "• **Algorithm:** Repeatedly bisect search range by comparing target with middle element.",
      "• **Mid Calculation:** Use `mid = left + Math.floor((right - left) / 2)` to eliminate integer overflow.",
      "• **Complexity:** **`O(log N)` Time Complexity** • **`O(1)` Space Complexity**."
    ]
  },
  {
    id: "polymorphism",
    pattern: /\bpolymorphism\b/i,
    lines: [
      "⭐ **Polymorphism in Object-Oriented Programming:**",
      "",
      "• **Definition:** The ability of different objects to respond to the same message/method call in their own class-specific manner.",
      "• **Compile-Time Polymorphism (Static / Overloading):**",
      "  - Multiple methods in the same class share the same name but have different parameter signatures.",
      "  - Resolved at compile time by the compiler.",
      "• **Runtime Polymorphism (Dynamic / Overriding):**",
      "  - A subclass provides a specific implementation of a method defined in its superclass or interface.",
      "  - Resolved dynamically at runtime via **Virtual Method Table (vtable)** dispatch.",
      "• **Key Benefit:** Loose coupling — caller code interacts with high-level interfaces without knowing concrete underlying implementations."
    ]
  },
  {
    id: "oop",
    pattern: /\boop\b|\bobject[- ]oriented\b|\bencapsulation\b|\binheritance\b/i,
    lines: [
      "⭐ **Core Pillars of Object-Oriented Programming (OOP):**",
      "",
      "• **Encapsulation:** Bundling data (state) and methods (behavior) within a class, and restricting direct access to internal components using access modifiers (`private`, `protected`).",
      "• **Abstraction:** Hiding complex internal implementation details and exposing only a clean, simple interface to consumers.",
      "• **Inheritance:** Enabling a new class to inherit attributes and methods from an existing class to foster reusability ('is-a' relationship). Modern design prefers composition over inheritance.",
      "• **Polymorphism:** Allowing entities to take on multiple forms through method overriding (dynamic) and method overloading (static)."
    ]
  },
  {
    id: "solid",
    pattern: /\bsolid (design )?principles?\b|\bSOLID\b/,
    lines: [
      "⭐ **SOLID Principles — Clean Software Architecture:**",
      "",
      "• **S — Single Responsibility Principle (SRP):** A class should have only one reason to change, handling exactly one responsibility.",
      "• **O — Open/Closed Principle (OCP):** Software entities should be open for extension, but closed for modification.",
      "• **L — Liskov Substitution Principle (LSP):** Subtypes must be substitutable for their base types without altering system correctness.",
      "• **I — Interface Segregation Principle (ISP):** Clients should not be forced to depend on interfaces they do not use (prefer small, focused interfaces).",
      "• **D — Dependency Inversion Principle (DIP):** High-level modules should depend on abstractions (interfaces), not concrete low-level implementations."
    ]
  },
  {
    id: "tcp-udp",
    pattern: /\b(tcp|udp)\b/i,
    lines: [
      "⭐ **TCP vs UDP — Transport Layer Protocol Comparison:**",
      "",
      "• **TCP (Transmission Control Protocol):**",
      "  - **Connection-Oriented:** Establishes connection via **3-Way Handshake (SYN -> SYN-ACK -> ACK)**.",
      "  - **Reliability:** Guaranteed delivery through sequence numbers, acknowledgments (ACKs), and automatic retransmissions.",
      "  - **Flow & Congestion Control:** Implements sliding window flow control and congestion avoidance algorithms.",
      "  - **Best for:** Web (HTTP/HTTPS), databases, file transfers, financial transactions.",
      "",
      "• **UDP (User Datagram Protocol):**",
      "  - **Connectionless:** Broadcasts datagrams immediately without handshake or state tracking.",
      "  - **No Delivery Guarantees:** Packets may arrive out-of-order or drop without retransmission.",
      "  - **Lowest Latency & Overhead:** Minimal 8-byte header overhead with zero handshake lag.",
      "  - **Best for:** Real-time gaming, live video/audio streaming, DNS queries, VoIP."
    ]
  },
  {
    id: "cap",
    pattern: /\b[Cc][Aa][Pp] [Tt]heorem\b|\bCAP\b/,
    lines: [
      "⭐ **CAP Theorem — Distributed Systems Trade-off:**",
      "",
      "• **Core Rule:** In any asynchronous network subject to partitions, a distributed data store can guarantee at most **two out of three** properties:",
      "  - **C — Consistency:** Every read receives the most recent write or an error.",
      "  - **A — Availability:** Every non-failing node returns a response for every request (never errors or times out).",
      "  - **P — Partition Tolerance:** The system continues functioning despite network packet loss or delayed messages.",
      "• **Real-World Reality:** Network partitions (**P**) are physically inevitable. Therefore, systems must choose between:",
      "  - **CP (Consistency + Partition Tolerance):** Rejects writes or times out during split-brain to protect data correctness (e.g. Spanner, HBase, ZooKeeper).",
      "  - **AP (Availability + Partition Tolerance):** Continues serving reads/writes using eventual consistency, reconciliation, or CRDTs (e.g. Cassandra, DynamoDB, Couchbase)."
    ]
  },
  {
    id: "api-styles",
    pattern: /\bgraphql\b|\bgrpc\b|\brestful\b|\brest (vs|versus|api|apis|service|services|endpoint|endpoints)\b/i,
    lines: [
      "⭐ **API Architecture Comparison: REST vs GraphQL vs gRPC:**",
      "",
      "• **REST (Representational State Transfer):** Standard HTTP verbs (`GET`, `POST`, `PUT`, `DELETE`) with resource URIs. Highly cacheable at HTTP layer; suffers from over-fetching and under-fetching.",
      "• **GraphQL:** Single endpoint where clients declare exact query structures. Solves over-fetching and allows multiple resource stitching in a single trip; requires complex caching and query depth protection.",
      "• **gRPC (Google Remote Procedure Call):** Runs over HTTP/2 using Protocol Buffers binary serialization. Extremely low latency, strong type generation, and bidirectional streaming; ideal for internal microservice communication."
    ]
  },
  {
    id: "process-thread",
    pattern: /\bprocess(es)? (vs\.?|versus|and|or) (a )?threads?\b|\bthreads? (vs\.?|versus|and|or) (a )?process(es)?\b/i,
    lines: [
      "⭐ **Process vs Thread — Operating System Primitives:**",
      "",
      "• **Process:** Independent program instance with its own private address space, heap, memory descriptors, and OS handles. High context-switch cost; communication requires IPC (sockets, pipes, shared memory).",
      "• **Thread:** Smallest unit of execution scheduled within a process. Threads share the process heap, code, and global variables, but maintain individual stacks and registers. Low context-switch cost; requires synchronization (locks) to prevent data races."
    ]
  },
  {
    id: "deadlock",
    pattern: /\bdeadlocks?\b/i,
    lines: [
      "⭐ **Deadlock — Conditions & Prevention Strategies:**",
      "",
      "• **Definition:** A state where two or more threads are permanently blocked, each holding a lock that the other needs.",
      "• **4 Coffman Conditions Required for Deadlock:**",
      "  1. **Mutual Exclusion:** Resources cannot be shared simultaneously.",
      "  2. **Hold and Wait:** A thread holds resources while waiting for others.",
      "  3. **No Preemption:** Resources cannot be forcibly revoked.",
      "  4. **Circular Wait:** Closed chain of threads waiting on each other's locks.",
      "• **Prevention:** Acquire locks in a strict global ordering, use lock timeouts (`tryLock`), or implement lock-free concurrent data structures."
    ]
  },
  {
    id: "gc",
    pattern: /\bgarbage collect(ion|or|ors)?\b|\bgc\b/i,
    lines: [
      "⭐ **Garbage Collection (GC) — Memory Management:**",
      "",
      "• **Core Purpose:** Automatically identifies and reclaims heap memory occupied by objects that are no longer reachable from GC roots.",
      "• **Generational Hypothesis:** Most allocated objects die young. Heap is split into:",
      "  - **Young Generation (Eden, Survivor):** Frequently collected via fast Minor GC.",
      "  - **Old / Tenured Generation:** Long-lived objects collected via Major / Full GC.",
      "• **Algorithms:** Mark-Sweep (identifies live objects, frees remainder), Mark-Compact (defragments free space), Reference Counting (Python, Swift with cycle detectors)."
    ]
  },
  {
    id: "kafka",
    pattern: /\bkafka\b|\bconsumer lag\b/i,
    lines: [
      "⭐ **Apache Kafka & Distributed Streaming Architecture:**",
      "",
      "• **Topic & Partition Design:** Topics are divided into partitions for parallelism. Partition keys determine partition placement via Murmur2 hashing; ordered guarantees exist strictly within a single partition.",
      "• **Consumer Lag Triage:** Lag occurs when consumption rate < production rate. Address by increasing topic partitions and matching consumer instances up to partition count, tuning `max.poll.records`, or optimizing downstream processing.",
      "• **Exactly-Once Semantics (EOS):** Achieved via idempotent producer (`enable.idempotence=true` with transactional IDs) combined with `read_committed` consumer isolation.",
      "• **Fault Tolerance & ISR:** In-Sync Replicas (`min.insync.replicas=2`, `acks=all`) prevent data loss during broker failovers."
    ]
  },
  {
    id: "spark",
    pattern: /\b(py)?spark\b|\bdatabricks\b|\bshuffle spill\b|\bdata skew\b/i,
    lines: [
      "⭐ **Apache Spark & Databricks — Core Architecture & Optimization:**",
      "",
      "• **Driver vs Executor Execution:** Driver analyzes the DAG, optimizes via Catalyst Optimizer, and schedules tasks across Executor worker JVMs.",
      "• **Shuffle Spill & Remediation:** Shuffle spill (Memory to Disk) happens when executor memory is overwhelmed during wide transformations (`groupBy`, `join`). Fix by increasing `spark.sql.shuffle.partitions`, enabling Adaptive Query Execution (`spark.sql.adaptive.enabled = true`), or salting skewed keys.",
      "• **Data Skew Strategies:** Broadcast smaller tables (`broadcast(df)`) to bypass shuffle entirely; for skewed large joins, append a random salt key `0..N-1` to distribute partition hotspots evenly.",
      "• **Storage & Lakehouse:** Delta Lake uses Parquet data files with an ACID transaction log (`_delta_log`), enabling `OPTIMIZE` file compaction, `Z-ORDER` clustering for multi-column skip indexing, and Time Travel."
    ]
  },
  {
    id: "warehouse",
    pattern: /\bsnowflake\b|\bbigquery\b|\bdata warehous(e|es|ing)\b|\blakehouse\b|\bdbt\b/i,
    lines: [
      "⭐ **Cloud Data Warehousing & Modern Lakehouse (Snowflake / BigQuery / dbt):**",
      "",
      "• **Decoupled Compute & Storage:** Compute virtual warehouses scale independently from persistent columnar storage (S3/GCS/Azure Blob). Multi-cluster warehouses auto-suspend and auto-scale.",
      "• **Micro-partitioning & Pruning:** Data is automatically partitioned into immutable columnar micro-partitions (50-500MB). Clustering keys ensure aggressive partition pruning on high-cardinality filters.",
      "• **dbt Transformation Layer:** Modular ELT using SQL `ref()` macros. Implements lineage DAGs, incremental models (`is_incremental()`), schema tests, and documentation.",
      "• **Zero-Copy Cloning & Time Travel:** Instant environment replication for staging/QA without physical data duplication via metadata pointers."
    ]
  },
  {
    id: "database",
    pattern: /\bacid\b|\bindexing\b|\bdatabase (index|indexes|query|queries|design|performance|transactions?)\b|\bsql (joins?|performance|indexes)\b|\btransaction isolation\b/i,
    lines: [
      "⭐ **Database Design, SQL Performance & Storage Engines:**",
      "",
      "• **ACID Guarantees:** **Atomicity** (WAL / undo logs), **Consistency** (schema invariants and foreign keys), **Isolation** (MVCC snapshots and transaction isolation levels: Read Committed vs Serializable), **Durability** (fsync to non-volatile disk).",
      "• **Indexing Strategies:** B+ Trees for range queries, sorting, and prefix scans; Hash indexes for exact key lookups. Create composite indexes ordered by column cardinality.",
      "• **Join Algorithms:** Nested Loop (small sets / indexed inner), Hash Join (large unsorted equi-joins using in-memory build phase), Merge Join (pre-sorted streams).",
      "• **Row vs Columnar Storage:** Row stores (PostgreSQL, MySQL) excel at OLTP point-writes and full-row fetches; Columnar formats (Parquet, ORC, Snowflake) compress dramatically and scan only queried columns for OLAP aggregates."
    ]
  },
  {
    id: "containers",
    pattern: /\bdocker\b|\bkubernetes\b|\bk8s\b|\bcontainer orchestration\b/i,
    lines: [
      "⭐ **Cloud-Native Infrastructure & Container Orchestration:**",
      "",
      "• **Container Fundamentals:** Docker packages application code and OS userland dependencies using Linux cgroups (resource limits) and namespaces (isolation).",
      "• **Kubernetes Workload Primitives:** Pods (smallest schedulable unit), Deployments (declarative replica management & zero-downtime rolling updates), Services (ClusterIP/LoadBalancer stable networking).",
      "• **High Availability & Autoscaling:** Horizontal Pod Autoscaler (HPA) driven by CPU/Memory or custom Prometheus metrics; cluster autoscaler scales node pools.",
      "• **Networking & Ingress:** Ingress controllers (Nginx, Envoy) handle TLS termination, path-based routing, and load balancing across microservices."
    ]
  },
  {
    id: "python-internals",
    pattern: /\bgil\b|\bglobal interpreter lock\b|\bpython\b.*\b(concurrency|multiprocessing|multithreading|generators?|asyncio|memory management|internals)\b/i,
    lines: [
      "⭐ **Python Performance, Concurrency & Core Internals:**",
      "",
      "• **Global Interpreter Lock (GIL):** Mutex preventing multiple native threads from executing Python bytecodes simultaneously in CPython. Use `multiprocessing` for CPU-bound tasks and `asyncio` / `threading` for I/O-bound concurrency.",
      "• **Generators & Iterators:** `yield` produces memory-efficient lazy evaluation streams without loading multi-gigabyte datasets into memory at once.",
      "• **Memory Management:** Reference counting combined with a generational cyclic garbage collector for circular references. Use `__slots__` to suppress instance `__dict__` for high-volume objects.",
      "• **Typing & Clean Architecture:** Use `dataclasses`, Pydantic for validation, and typing annotations for defensive, production-ready pipelines."
    ]
  }
];

const INTRO_PATTERN =
  /\b(tell me about yourself|explain yourself|introduce yourself|walk (me )?through your (resume|background)|your elevator pitch|who are you|tell me about your (background|role)|what is your background|why should we hire you)\b/i;

const BEHAVIORAL_PATTERN =
  /\btell me about a time\b|\bdescribe a (time|situation)\b|\b(conflict|disagreement|disagreed) with\b|\byour (biggest )?(failure|mistake|weakness|challenge)s?\b|\bleadership (experience|style)\b/i;

const list = (items?: string[], max = 6) => items?.filter(Boolean).slice(0, max).join(", ") ?? "";

function introduction(profile: CandidateProfile): string {
  const name = profile.name || "[your name]";
  const role = profile.targetRole || "[your current role]";
  const years = profile.yearsExp || "[number of years]";
  const stack = [list(profile.primaryLanguages), list(profile.frameworks)].filter(Boolean).join(", ") || "[your main technologies]";
  const work = profile.keyProjects?.trim() || "[a recent project and its result]";
  const metrics = profile.keyMetrics?.filter(Boolean).slice(0, 3) ?? [];

  return [
    "### 🎙️ The 60-Second Elevator Pitch",
    "",
    `"Hi, thanks for having me. I'm **${name}**, a **${role}** with **${years}** of experience. I work mainly with **${stack}**.`,
    "",
    `Most recently: **${work}**."`,
    "",
    "#### 📌 Points to Emphasize:",
    ...(metrics.length > 0
      ? metrics.map((m) => `* From your resume: ${m}`)
      : ["* [Add one or two measurable results you can explain in detail]"]),
    "",
    "#### 💡 How to Close:",
    "Say which part of this role interests you and how your experience relates to it."
  ].join("\n");
}

function starOutline(prompt: string, profile: CandidateProfile): string {
  const facts = [profile.keyProjects?.trim(), ...(profile.keyMetrics ?? [])].filter(Boolean).slice(0, 4);
  return [
    "### 🌟 STAR Framework Outline",
    `**Question:** "${prompt}"`,
    "",
    "Fill this in with something that really happened. No story has been written for you.",
    "",
    "#### 1. Situation:",
    "[Where you were, and what was going wrong]",
    "",
    "#### 2. Task:",
    "[What you were personally responsible for]",
    "",
    "#### 3. Action:",
    "[Two or three things you did, and why you chose them]",
    "",
    "#### 4. Result:",
    "[What changed, with a number if you have one, and what you learned]",
    ...(facts.length > 0 ? ["", "#### 📌 From your resume, if relevant:", ...facts.map((f) => `* ${f}`)] : [])
  ].join("\n");
}

function genericOutline(prompt: string): string {
  return [
    `⭐ **No offline answer is available for: ${prompt.trim()}**`,
    "",
    "Add an API key in Settings for a real answer. Until then, this outline can help you structure your own:",
    "",
    "• **Define it:** what it is and the problem it solves.",
    "• **Explain how it works:** the main components, steps or data flow.",
    "• **Give an example:** a short piece of code or a design you know well.",
    "• **Discuss trade-offs:** time and space cost, edge cases, and alternatives."
  ].join("\n");
}

export function buildOfflineAnswer(prompt: string, mode: AssistantMode, profile: CandidateProfile): string {
  const isBehavioral = BEHAVIORAL_PATTERN.test(prompt);
  if (INTRO_PATTERN.test(prompt)) return introduction(profile);
  // "Tell me about a time a deadlock..." asks for a story, not a definition
  if (isBehavioral) return starOutline(prompt, profile);

  const topic = TOPICS.find((t) => t.pattern.test(prompt));
  if (topic) return topic.lines.join("\n");

  return mode === "behavioral" ? starOutline(prompt, profile) : genericOutline(prompt);
}
