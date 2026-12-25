import { describe, it, expect } from 'vitest';
import { buildOfflineAnswer } from '../../services/offlineTemplates';
import type { CandidateProfile } from '../../types';

const mockProfile: CandidateProfile = {
  name: 'Alex Morgan',
  targetRole: 'Senior Data Engineer',
  yearsExp: '8+ years',
  primaryLanguages: ['Python', 'SQL', 'PySpark'],
  frameworks: ['Databricks', 'Kafka'],
  keyProjects: 'Architected high-scale streaming platform',
  customGuidelines: ''
};
const blankProfile: CandidateProfile = {
  name: '', targetRole: '', yearsExp: '', primaryLanguages: [], frameworks: [], keyProjects: '', customGuidelines: ''
};

describe('buildOfflineAnswer', () => {
  const callLocalSynthesis = (prompt: string, mode: any = 'coding') => {
    return buildOfflineAnswer(prompt, mode, mockProfile);
  };

  it('synthesizes technical concept: Binary Tree / BST', () => {
    const response = callLocalSynthesis('Explain binary tree and bst traversals');
    expect(response).toContain('Binary Tree & Binary Search Tree');
    expect(response).toContain('In-Order');
    expect(response).toContain('O(log N)');
  });

  it('synthesizes technical concept: Linked List Cycle Detection', () => {
    const response = callLocalSynthesis('how does cycle detection work in a linked list?');
    expect(response).toContain('Linked List');
    expect(response).toContain("Floyd's Tortoise & Hare");
    expect(response).toContain('`O(1)` space complexity');
  });

  it('synthesizes technical concept: Hash Map Internals', () => {
    const response = callLocalSynthesis('Explain hash map collision resolution strategies');
    expect(response).toContain('Hash Map & Hash Table Internals');
    expect(response).toContain('Chaining');
    expect(response).toContain('Open Addressing');
  });

  it('synthesizes technical concept: Apache Spark Shuffle Spill', () => {
    const response = callLocalSynthesis('How do you troubleshoot shuffle spill in Spark?');
    expect(response).toContain('Apache Spark & Databricks — Core Architecture');
    expect(response).toContain('Shuffle Spill');
    expect(response).toContain('Data Skew');
  });

  it('synthesizes technical concept: Kafka Consumer Groups', () => {
    const response = callLocalSynthesis('How do kafka consumer groups and partition assignment work?');
    expect(response).toContain('Apache Kafka & Distributed Streaming Architecture');
    expect(response).toContain('Topic & Partition Design');
    expect(response).toContain('Consumer Lag');
  });

  it('synthesizes technical concept: SQL Indexing & ACID', () => {
    const response = callLocalSynthesis('Explain B-Tree indexing and ACID properties in SQL databases');
    expect(response).toContain('Database Design, SQL Performance & Storage Engines');
    expect(response).toContain('ACID Guarantees');
    expect(response).toContain('B+ Trees');
  });

  it('synthesizes technical concept: CAP Theorem', () => {
    const response = callLocalSynthesis('Compare CAP theorem and eventual consistency');
    expect(response).toContain('CAP Theorem — Distributed Systems Trade-off');
    expect(response).toContain('Consistency');
    expect(response).toContain('Partition Tolerance');
  });

  it('does NOT trigger elevator pitch when technical question contains "what do you do"', () => {
    const response = callLocalSynthesis('What do you do if a database query is slow?');
    // Must NOT be the elevator pitch!
    expect(response).not.toContain('The 60-Second Elevator Pitch');
    expect(response).not.toContain("Hi, thanks for having me! I'm");
  });

  it('does NOT trigger elevator pitch when technical question contains "your experience"', () => {
    const response = callLocalSynthesis('In your experience with Spark, how do you handle data skew?');
    expect(response).not.toContain('The 60-Second Elevator Pitch');
    expect(response).toContain('Apache Spark');
  });

  it('returns personalized elevator pitch when explicitly asked to introduce yourself', () => {
    const response = callLocalSynthesis('Tell me about yourself');
    expect(response).toContain('The 60-Second Elevator Pitch');
    expect(response).toContain('Alex Morgan');
    expect(response).toContain('Senior Data Engineer');
  });

  it('returns STAR framework for behavioral interview questions', () => {
    const response = callLocalSynthesis('Tell me about a time you had a technical disagreement with a team member', 'behavioral');
    expect(response).toContain('STAR Framework');
    expect(response).toContain('Situation:');
    expect(response).toContain('Task:');
    expect(response).toContain('Action:');
    expect(response).toContain('Result:');
  });

  it.each([
    'How do you escape user input?',
    'How would you increase system capacity?',
    'What are your interests outside work?',
    'How do you restore a backup?',
    'What makes a solid test suite?',
    'Find the container with most water',
    'Sort a dictionary by value in Python',
    'Explain how a decision tree is trained'
  ])('gives an outline, not an unrelated topic, for: %s', (prompt) => {
    expect(callLocalSynthesis(prompt)).toContain('No offline answer is available');
  });

  it.each([
    ['What is the CAP theorem?', 'CAP Theorem'],
    ['Explain the SOLID principles', 'SOLID Principles'],
    ['Compare REST vs GraphQL', 'API Architecture'],
    ['TCP or UDP for video?', 'TCP vs UDP'],
    ['What is the difference between a process and a thread?', 'Process vs Thread'],
    ['Solve two sum', 'Two Sum'],
    ['What is the GIL?', 'Python Performance']
  ])('still recognizes: %s', (prompt, expected) => {
    expect(callLocalSynthesis(prompt)).toContain(expected);
  });

  it('never invents experience', () => {
    const answers = [
      buildOfflineAnswer('Tell me about yourself', 'coding', blankProfile),
      buildOfflineAnswer('Tell me about a time you failed', 'behavioral', blankProfile),
      callLocalSynthesis('Tell me about a time you fixed a deadlock')
    ];
    for (const answer of answers) {
      expect(answer).toContain('[');
      expect(answer).not.toMatch(/\d+(\.\d+)?%|\b3x\b|SLA/);
    }
  });
});
