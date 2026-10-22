import React from 'react';
import {ScientificDestinationProvider,useScientificDestination} from './scientific-destination-context.js';
import {settingsDestinationPanel} from '../shared/workspace-settings-destinations.js';
/** Wrap only the currently opened destination surface. No configuration writes. */
export function SettingsDestinationProvider(props){return React.createElement(ScientificDestinationProvider,{...props,destinationPanel:settingsDestinationPanel});}
export const useSettingsDestination=useScientificDestination;
