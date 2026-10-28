import React from 'react';
import {SettingsControl} from './settings-destination-context.js';
import {useNavigationPreferencesContext} from './navigation-preferences.js';
import {NAVIGATION_PROFILES,NAVIGATION_DIRECTIONS} from '../shared/navigation-wheel.js';
export default function NavigationInputControls(){const navigation=useNavigationPreferencesContext();return <fieldset className="navigation-input-controls" disabled={!navigation.available}>
 <legend>Wheel and trackpad navigation</legend>
 <label>Navigation input profile <SettingsControl id="settings.navigation.input-profile" unavailableReason="Verified account navigation preferences are not available yet."><select aria-label="Navigation input profile" value={navigation.profile} disabled={!navigation.available} onChange={event=>navigation.setProfile(event.target.value)}>{NAVIGATION_PROFILES.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></SettingsControl></label>
 <label>Scroll direction <SettingsControl id="settings.navigation.scroll-direction" unavailableReason="Verified account navigation preferences are not available yet."><select aria-label="Scroll direction" value={navigation.direction} disabled={!navigation.available} onChange={event=>navigation.setDirection(event.target.value)}>{NAVIGATION_DIRECTIONS.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></SettingsControl></label>
 <p>{navigation.profile==='trackpad'?'Two-finger scroll pans the genomic window; pinch zooms. Pinch at a chromosome to open it.':navigation.profile==='mouse'?'Vertical mouse wheel zooms; horizontal wheel pans the genomic window. Ctrl/Command-wheel stays with the browser.':'Legacy wheel zoom uses vertical wheel movement; horizontal-only movement stays native.'} System direction uses the wheel deltas supplied by your operating system. Reverse direction deliberately reverses scrolling, not pinch zoom. Panels keep native scrolling.</p>
 {navigation.message&&<p role="status">{navigation.message}</p>}
 </fieldset>;}
