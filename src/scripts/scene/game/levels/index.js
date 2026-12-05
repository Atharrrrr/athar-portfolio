/** The bring-up campaign, in order: one level per layer of the robot. */
import wire from './wire.js';
import tune from './tune.js';
import map from './map.js';
import arm from './arm.js';
import deliver from './deliver.js';
import fleet from './fleet.js';
import diagnose from './diagnose.js';
import teach from './teach.js';

export const LEVELS = [wire, tune, map, arm, deliver, fleet, diagnose, teach];
