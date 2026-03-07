/**
 * In-memory job store with event emitter
 * 
 * Tracks migration and assessment jobs with logs and status updates
 */

import { EventEmitter } from "events";

class JobStore extends EventEmitter {
  constructor() {
    super();
    this.jobs = new Map();
  }

  /**
   * Create a new job
   * @param {string} jobId - Unique job identifier
   * @param {object} data - Initial job data
   */
  createJob(jobId, data) {
    const job = {
      id: jobId,
      ...data,
      status: "pending",
      stage: "init",
      logs: [],
      createdAt: new Date().toISOString(),
    };

    this.jobs.set(jobId, job);
    this.emit("create", jobId, job);
    return job;
  }

  /**
   * Update job data
   * @param {string} jobId - Job identifier
   * @param {object} updates - Data to merge
   */
  updateJob(jobId, updates) {
    const job = this.jobs.get(jobId);
    if (!job) {
      throw new Error(`Job ${jobId} not found`);
    }

    Object.assign(job, updates, {
      updatedAt: new Date().toISOString(),
    });

    this.emit("update", jobId, job);
    return job;
  }

  /**
   * Add a log entry to a job
   * @param {string} jobId - Job identifier
   * @param {string} message - Log message
   * @param {string} [level='info'] - Log level
   */
  addLog(jobId, message, level = "info") {
    const job = this.jobs.get(jobId);
    if (!job) {
      throw new Error(`Job ${jobId} not found`);
    }

    const logEntry = {
      timestamp: new Date().toISOString(),
      level,
      message,
    };

    job.logs.push(logEntry);
    job.updatedAt = new Date().toISOString();

    this.emit("log", jobId, logEntry);
    this.emit("update", jobId, job);
    return logEntry;
  }

  /**
   * Get a job by ID
   * @param {string} jobId - Job identifier
   * @returns {object|null} Job or null if not found
   */
  getJob(jobId) {
    return this.jobs.get(jobId) || null;
  }

  /**
   * Get all jobs
   * @returns {Array<object>} All jobs sorted by creation time (newest first)
   */
  getAllJobs() {
    return Array.from(this.jobs.values()).sort((a, b) => {
      return new Date(b.createdAt) - new Date(a.createdAt);
    });
  }

  /**
   * Delete a job
   * @param {string} jobId - Job identifier
   */
  deleteJob(jobId) {
    const job = this.jobs.get(jobId);
    if (job) {
      this.jobs.delete(jobId);
      this.emit("delete", jobId, job);
    }
  }

  /**
   * Clear all jobs
   */
  clear() {
    this.jobs.clear();
    this.emit("clear");
  }

  /**
   * Get jobs by type
   * @param {string} type - Job type ('migration' or 'assessment')
   * @returns {Array<object>} Filtered jobs
   */
  getJobsByType(type) {
    return this.getAllJobs().filter(job => job.type === type);
  }

  /**
   * Get jobs by status
   * @param {string} status - Job status
   * @returns {Array<object>} Filtered jobs
   */
  getJobsByStatus(status) {
    return this.getAllJobs().filter(job => job.status === status);
  }
}

// Singleton instance
export const jobStore = new JobStore();
