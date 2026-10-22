import {createContext} from 'react';
import {presentationBudgets} from '../shared/adaptive-presentation.js';
export const PresentationBudgetContext=createContext(presentationBudgets.full);
