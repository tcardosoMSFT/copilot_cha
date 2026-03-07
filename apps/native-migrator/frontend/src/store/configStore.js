import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export const useConfigStore = create(
  persist(
    (set, get) => ({
      githubOrg: '',
      githubPat: '',
      adoPat: '',
      migrationMethod: 'graphql',
      
      setGithubOrg: (value) => set({ githubOrg: value }),
      setGithubPat: (value) => set({ githubPat: value }),
      setAdoPat: (value) => set({ adoPat: value }),
      setMigrationMethod: (value) => set({ migrationMethod: value }),
      
      isConfigured: () => {
        const state = get();
        return !!(state.githubOrg && state.githubPat && state.adoPat);
      },
      
      clearConfig: () => set({
        githubOrg: '',
        githubPat: '',
        adoPat: '',
        migrationMethod: 'graphql',
      }),
    }),
    {
      name: 'ado-migration-config',
    }
  )
);
