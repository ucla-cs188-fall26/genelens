import {createContext,useContext} from 'react';
export const RecoveryOverviewContext=createContext(null);
export const useRecoveryOverview=()=>useContext(RecoveryOverviewContext);
