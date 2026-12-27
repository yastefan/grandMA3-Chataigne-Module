// The Grand Masters in the order of their numbers, starting with 1
var GRAND_MASTERS = [
  "Master", "World", "Highlight", "Lowlight", "Solo", "Rate", "Reserved", "ProgramTime",
  "ProgramXFade", "ExecutorTime", "ExecutorXFade", "Blind", "SoundOut", "SoundIn", "SoundFade"
];

// Each user profile has its own set of these Grand Masters. grandMA3 ignores their OSC address,
// but they can be moved with a command
var USER_GRAND_MASTERS = [
  "Highlight", "Lowlight", "Solo", "ProgramTime", "ProgramXFade", "ExecutorTime", "ExecutorXFade",
  "Blind"
];

// These five report under a user profile, e.g. FaderSolo on "/14.19.2.1.1.1" for user profile 2,
// and can also be moved there. The other three all report as FaderMaster on "/14.19.2.1.1", so
// they cannot be told apart
var USER_PROFILES_PREFIX = "14.19";
var USER_GRAND_MASTER_FADERS = {
  "FaderHighlight": { master: "Highlight", path: "1.1.1" },
  "FaderLowlight": { master: "Lowlight", path: "1.1.1" },
  "FaderSolo": { master: "Solo", path: "1.1.1" },
  "FaderTime": { master: "ProgramTime", path: "1.1.3" },
  "FaderCrossFade": { master: "ProgramXFade", path: "1.1.3" }
};

// Helper function to list the names of numbered masters, e.g. "Speed1" to "Speed15"
function getNumberedNames(name, count) {
  var names = [];
  for (var i = 1; i <= count; i++) {
    names.push(name + i);
  }
  return names;
}

var SPEED_MASTERS = getNumberedNames("Speed", 15);
SPEED_MASTERS.push("BPM");
var PLAYBACK_MASTERS = getNumberedNames("Playback", 50);
var TIMING_MASTERS = getNumberedNames("Timing", 50);

// The OSC addresses of grandMA3 objects, without the object's own number at the end. The versions
// are the values of the Compatibility parameter. When the addresses change in a new version of
// grandMA3, add it here and to the Compatibility options in module.json, and check the addresses
// of the user profiles above
var OSC_MAPS = {
  "2.2": {
    worlds: { prefix: "14.14.1.1" },
    groups: { prefix: "14.14.1.5" },
    sequences: { prefix: "14.14.1.6" },
    grand: { prefix: "14.13.2", names: GRAND_MASTERS },
    speed: { prefix: "14.13.3", names: SPEED_MASTERS },
    playback: { prefix: "14.13.4", names: PLAYBACK_MASTERS },
    timing: { prefix: "14.13.5", names: TIMING_MASTERS }
  },
  "2.5": {
    worlds: { prefix: "14.14.1.1" },
    groups: { prefix: "14.14.1.6" },
    sequences: { prefix: "14.14.1.7" },
    grand: { prefix: "14.13.2", names: GRAND_MASTERS },
    speed: { prefix: "14.13.3", names: SPEED_MASTERS },
    playback: { prefix: "14.13.4", names: PLAYBACK_MASTERS },
    timing: { prefix: "14.13.5", names: TIMING_MASTERS }
  }
};

// Helper function to list the object types of each version by their prefix
function getOscTypes() {
  var types = {};
  var versions = util.getObjectProperties(OSC_MAPS);
  for (var i = 0; i < versions.length; i++) {
    var map = OSC_MAPS[versions[i]];
    var names = util.getObjectProperties(map);
    var typesByPrefix = {};
    for (var j = 0; j < names.length; j++) {
      typesByPrefix[map[names[j]].prefix] = names[j];
    }
    types[versions[i]] = typesByPrefix;
  }
  return types;
}

// Tells what a received address belongs to, e.g. OSC_TYPES["2.5"]["14.14.1.7"] is "sequences"
var OSC_TYPES = getOscTypes();

// The containers in the module's values that hold the learned objects of each type
var VALUE_CONTAINERS = {
  worlds: ["Worlds"],
  groups: ["Groups"],
  sequences: ["Sequences"],
  grand: ["Masters", "Grand"],
  speed: ["Masters", "Speed"],
  playback: ["Masters", "Playback"],
  timing: ["Masters", "Timing"]
};

var sequenceContainer = {};
var sync_queue = [[], [], [], []];

// When grandMA3 sends several values at once, a two-way mapping can write an older one back
// after newer ones arrived. Values received this recently are not sent back. grandMA3
// observed sending up to about 35 per second while a fader moves rapidly, so this is more than enough
var ECHO_SECONDS = 0.2;
var ECHO_COUNT = 16;

// A mapping can write to a value as soon as it is learned. For this many seconds, changes to
// that value are not sent, so that learning it does not move anything in grandMA3
var LEARN_SECONDS = 1;
var lastLearnedTime = 0;

function init() {
  script.log("grandMA3 module loaded");

  // Sequences learned with an older version of this module are not removable yet
  if (local.values.sequences) {
    var sequence_containers = local.values.sequences.getContainers();
    for (var i = 0; i < sequence_containers.length; i++) {
      makeRemovable(sequence_containers[i]);
    }
  }
}

// Helper function to get the address of an object, e.g. "/14.14.1.7.1" for sequence 1
function getOscAddress(type, number) {
  var map = OSC_MAPS[local.parameters.compatibility.get()];
  return "/" + map[type].prefix + "." + number;
}

// Helper function to get the number of an object by its name, or 0 if this version has none.
// Other objects, such as groups, are known by their number
function getOscNumber(type, name) {
  var names = OSC_MAPS[local.parameters.compatibility.get()][type].names;
  return names === undefined ? parseInt(name) : names.indexOf(name) + 1;
}

// Helper function to get the name of a master by its number, or null if it does not exist.
// Other objects, such as groups, have no names here and are known by their number
function getOscName(type, number) {
  var names = OSC_MAPS[local.parameters.compatibility.get()][type].names;
  return names === undefined ? number : names[parseInt(number) - 1];
}

function moduleParameterChanged(param) {
  if (!param.isParameter()) return; // A trigger, such as Clear Values, has no value to log
  script.log(param.name + " parameter changed, new value: " + param.get());
}

function moduleValueChanged(value) {
  if (VALUE_CONTAINERS[value.getParent().getParent().name] !== undefined) {
    sendLearnedValue(value);
  }
  else if (value.getParent().name == "control") {
    setControl(value.name, value.get());
  }
  else if (value.getParent().getParent().name == "startshow") {
    setFX(value.getParent().name, value.name, value.get());
  }
}

// Send a changed value of a learned object to grandMA3, unless grandMA3 already has it
function sendLearnedValue(param) {
  var command = param.niceName; // The grandMA3 command, e.g. "Go+". The name would have been "go_"

  // Running is a status calculated by this module, not a grandMA3 command
  if (command == "Running") return;

  var known = getKnownValues(param);
  if (isWithinSeconds(known.learnedTime, LEARN_SECONDS)) {
    if (param.isParameter()) param.set(known.latest); // Keep what grandMA3 has
    return;
  }

  var address = getLearnedAddress(param);
  if (address == null) return;

  if (!param.isParameter()) {
    if (!isWithinSeconds(known.firedTime, ECHO_SECONDS)) pushButton(address, command, 1);
    return;
  }

  var newValue = param.get();
  if (isKnownValue(known, newValue)) return;

  // From here on, going back to an earlier value is a new change and not an echo
  for (var i = 0; i < ECHO_COUNT; i++) {
    known.values[i] = newValue;
  }
  known.latest = newValue;

  if (command.indexOf("Fader") == 0) {
    moveFader(address, command, newValue);
  }
  else {
    pushButton(address, command, newValue);
  }
}

// Helper function to get the address of a learned value, or null if this version has none
function getLearnedAddress(param) {
  var container = param.getParent();
  if (USER_GRAND_MASTERS.indexOf(container.niceName) != -1) {
    return param.getAttribute("description"); // See keepAddress
  }

  var type = container.getParent().name;
  var number = getOscNumber(type, container.niceName);
  return number == 0 ? null : getOscAddress(type, number);
}

function setControl(command, value) {
  if(value) {
    local.send("/cmd", command + " on");
  }
  else {
    local.send("/cmd", command + " off");
  }
}

function setFX(fx_group, fx_name, value) {
  var sequence_number = parseInt(fx_name.substring(fx_name.length - 1, fx_name.length), 10);
  var offset = 0;

  if(fx_group == "dimmer") { offset = 5454; }
  else if(fx_group == "position") { offset = 5472; }
  else if(fx_group == "color") { offset = 5490; }

  if(value) {
    pushSequenceButton(sequence_number, offset, "On", 1);
  }
  else {
    pushSequenceButton(sequence_number, offset, "Off", 1);
  }
}

function moveExecutorFader(page, executor, offset, value) {
  var range = local.parameters.faderRange.get();
  executor = executor + offset;
  if(page == 0)
  {
    local.send("/Fader" + executor + "/", value*range);
  }
  else
  {
    local.send("/Page" + page + "/Fader" + executor + "/", value*range);
  }
}

function pushExecutorButton(page, executor, offset, value) {
  if(value) value = 1;
  executor = executor + offset;
  if(page == 0)
  {
    local.send("/Key" + executor + "/", value);
  }
  else
  {
    local.send("/Page" + page + "/Key" + executor + "/", value);
  }
}

function changeExecutorSpeedscale(page, executor, offset, scale) {
  executor = executor + offset;
  var command = "";

  if(page == 0)
  {
    command = "set exec " + executor;
  }
  else
  {
    command = "set page " + page + "." + executor;
  }
  local.send("/cmd", command + " Property Speedscale " + scale);
}

function addExecutorToSyncList(page, executor, offset, list) {
  executor = executor + offset;
  var command = "";

  if(page == 0)
  {
    command = "exec " + executor;
  }
  else
  {
    command = "page " + page + "." + executor;
  }
  if (sync_queue[list-1].indexOf(command) == -1) {
    sync_queue[list-1].push(command);
  }
}

function syncExecutors(list) {
  if (sync_queue[list-1].length) {
    command_string = "";

    for (var i = 0; i < sync_queue[list-1].length; i++) {
      command_string = command_string + "goto " + sync_queue[list-1][i] + " cue /NC;";
    }
    local.send("/cmd", command_string);
    sync_queue[list-1] = [];
  }
}

function turnExecutorEncoder(page, executor, offset, multiplicator) {
  executor = executor + offset;
  if(page == 0)
  {
    local.send("/Encoder" + executor + "/", multiplicator);
  }
  else
  {
    local.send("/Page" + page + "/Encoder" + executor + "/", multiplicator);
  }
}

// Helper function to move a fader of the object with this address
function moveFader(address, fader, value) {
  var range = local.parameters.faderRange.get();
  local.send(address, fader, 1, value*range);
}

// Helper function to press or release a button of the object with this address
function pushButton(address, button, value) {
  value = value ? 1 : 0; // A mapping can pass 0.0, which grandMA3 does not accept as a release
  local.send(address, button, value);
}

function moveSequenceFader(sequenceNumber, offset, fader, value) {
  moveFader(getOscAddress("sequences", sequenceNumber + offset), fader, value);
}

function pushSequenceButton(sequenceNumber, offset, button, value) {
  pushButton(getOscAddress("sequences", sequenceNumber + offset), button, value);
}

function moveGrandMasterFader(grandMaster, value) {
  var number = getOscNumber("grand", grandMaster);
  if (number == 0) {
    script.logWarning("grandMA3 has no Grand Master " + grandMaster + " anymore, nothing was sent");
  }
  else if (USER_GRAND_MASTERS.indexOf(grandMaster) != -1) {
    // Master 2 is grandMA3's category for the Grand Masters, e.g. "Master 2.12" is Blind.
    // Commands always use percent, not the fader range
    sendCommand("FaderMaster Master 2." + number + " At " + util.toStringFixed(value*100, 2));
  }
  else {
    moveFader(getOscAddress("grand", number), "FaderMaster", value);
  }
}

function moveSpeedMasterFader(speedMaster, value) {
  moveFader(getOscAddress("speed", speedMaster), "FaderMaster", value);
}

function moveSpeedMasterBpmFader(speedMaster, value) {
  var range = local.parameters.faderRange.get();
  local.send(getOscAddress("speed", speedMaster), "FaderMaster", 1, Math.pow(value, 0.5243838)/0.17118);
}

function turnEncoder(encoder, multiplicator, value) {
  script.log("Attribute " + encoder + " at + " + value*multiplicator);
  local.send("/cmd", "Attribute " + encoder + " at + " + value*multiplicator);
}

function setProgrammerColor(color, layer) {
  var r =  "Attribute ColorRGB_R At " + layer + " Decimal16 " + Math.round(color[0] * 65535) + "; ";
  var g =  "Attribute ColorRGB_G At " + layer + " Decimal16 " + Math.round(color[1] * 65535) + "; ";
  var b =  "Attribute ColorRGB_B At " + layer + " Decimal16 " + Math.round(color[2] * 65535) + "; ";

  local.send("/cmd", r+g+b);
}

function sendCommand(command) {
  local.send("/cmd", command);
}

function setPreview(onStatus) {
  local.values.preview.set(onStatus);
  if(onStatus) {
    local.send("/cmd", "preview on");
  }
  else {
    local.send("/cmd", "preview off");
  }
}

function setBlind(onStatus) {
  local.values.blind.set(onStatus);
  if(onStatus) {
    local.send("/cmd", "blind on");
  }
  else {
    local.send("/cmd", "blind off");
  }
}

function setFreeze(onStatus) {
  local.values.freeze.set(onStatus);
  if(onStatus) {
    local.send("/cmd", "freeze on");
  }
  else {
    local.send("/cmd", "freeze off");
  }
}

function showGuiElements(visible) {
  var m =  "Set Root 2.3.1.1 Property showMainMenu " + visible + "; ";
  var c =  "Set Root 2.3.1.1 Property showCmdLine " + visible + "; ";
  var e =  "Set Root 2.3.1.1 Property showEncoderBar " + visible;

  local.send("/cmd", m+c+e);
}

function switchView(view) {
  local.send("/cmd", "call ViewButton 1." + view);
}

function selectPage(page) {
  local.send("/cmd", "Select Page " + page);
}

function oscEvent(address, args) {
  var address_list = address.split(".");
  var number = address_list[address_list.length - 1];
  // What is left without the "/" and the number, e.g. "14.14.1.7"
  var prefix = address.substring(1, address.length - number.length - 1);
  var type = OSC_TYPES[local.parameters.compatibility.get()][prefix];

  if (type == "sequences") {
    processSequence(number, args);
  }
  else if (type !== undefined) {
    processObject(type, getOscName(type, number), address, args);
  }
  else {
    processObject("grand", getUserGrandMaster(address, args[0]), address, args);
  }
}

// Helper function to get the name of a Grand Master that reports under a user profile, or null
// for any other address
function getUserGrandMaster(address, command) {
  var fader = USER_GRAND_MASTER_FADERS[command];
  if (fader === undefined) return null;

  var userProfile = address.split(".")[2];
  var expected = "/" + USER_PROFILES_PREFIX + "." + userProfile + "." + fader.path;
  return address == expected ? fader.master : null;
}

// Helper function to parse and scale fader values, limited to 0-1
function parseAndScaleFaderValue(valueString, range) {
  var value = parseFloat(valueString);
  return (value === value) ? Math.max(0, Math.min(1, value / range)) : valueString; // Check if not NaN
}

// Global tracker for sequence running-states
var SequenceStateTracker = {
  runningStates: {},

  getRunningState: function(sequence) {
    return this.runningStates[sequence];
  },

  setRunningState: function(sequence, state) {
    this.runningStates[sequence] = state;
  }
};

// Command mappings that result in a running-state transition
var PERMANENT_COMMANDS = {
  "go+": { requiresValueOne: true, setsTo: true },
  "on": { requiresPositive: true, setsTo: true },
  "fadermaster": { usesArgs2: true, setsToValue: true },
  "fadertemp": { usesArgs2: true, setsToValue: true },
  ">>>": { requiresValueOne: true, setsTo: true },
  "<<<": { requiresValueOne: true, setsTo: true },
  "goto": { requiresPositive: true, setsTo: true },
  "off": { requiresPositive: true, setsTo: false }
};

// Commands that return to the original running state
var TEMP_MODIFIERS = {
  "temp": "positive",
  "flash": "positive",
  "black": "negative",
  "swap": "negative" // MA3 actually spells it this way
};

var FADER_COMMANDS = {
  "fadermaster": true,
  "fadertemp": true
};

// Chataigne gives both commands of a pair the same internal name ("go_" or "___"). The first
// one learned in a container keeps it, and the second one needs its own
var SAME_NAME_COMMANDS = {
  "Go+": { sameNameAs: "Go-", ownName: "goPlus" },
  "Go-": { sameNameAs: "Go+", ownName: "goMinus" },
  ">>>": { sameNameAs: "<<<", ownName: "goFastForward" },
  "<<<": { sameNameAs: ">>>", ownName: "goFastBackward" }
};

// Helper function to create the container of an object, e.g. Masters > Grand > SoundOut
function createObjectContainer(type, name) {
  var container = script.getParent().getParent().values;
  for (var i = 0; i < VALUE_CONTAINERS[type].length; i++) {
    container = container.addContainer(VALUE_CONTAINERS[type][i]);
  }
  container = container.addContainer(name);
  makeRemovable(container);
  return container;
}

// Helper function to give a container a remove button in Chataigne
function makeRemovable(container) {
  container.loadJSONData({ "removable": true });
}

// Helper function to get the container of an object, or null if it was not learned
function getObjectContainer(type, name) {
  var container = script.getParent().getParent().values;
  for (var i = 0; i < VALUE_CONTAINERS[type].length && container != null; i++) {
    container = getContainerByLabel(container, VALUE_CONTAINERS[type][i]);
  }
  return container == null ? null : getContainerByLabel(container, name);
}

// Helper function to get a container by its label. Its name can differ, e.g. "bpm" for "BPM"
function getContainerByLabel(parent, label) {
  var containers = parent.getContainers();
  for (var i = 0; i < containers.length; i++) {
    if (containers[i].niceName == label) return containers[i];
  }
  return null;
}

// Helper function to get a learned parameter by its label, which is the grandMA3 command.
// Its name can differ, e.g. "faderMaster" for "FaderMaster"
function getLearnedParameter(container, command) {
  var params = container.getControllables();
  for (var i = 0; i < params.length; i++) {
    if (params[i].niceName == command) return params[i];
  }
  return null;
}

// Helper function to initialize sequence state, starting from the Running value that was
// saved with the project
function initializeSequenceState(sequence, runningParam) {
  var existingState = SequenceStateTracker.getRunningState(sequence);
  if (!existingState) {
    var newState = {
      permanent: runningParam.get(),
      tempPositive: false,
      tempNegative: false
    };
    SequenceStateTracker.setRunningState(sequence, newState);
    return newState;
  }
  return existingState;
}

// Helper function to get or create Running parameter
function getRunningParameter(sequence, sequence_container) {
  var runningParam = getLearnedParameter(sequence_container, "Running");
  if (runningParam == null) {
    runningParam = sequence_container.addBoolParameter("Running", "Running", false);
    saveWithProject(runningParam);
    // Forget the state from before the sequence was removed
    SequenceStateTracker.setRunningState(sequence, undefined);
  }
  return runningParam;
}

// Helper function to save a parameter with the project. By default only its value is saved,
// which is not enough for Chataigne to create it again
function saveWithProject(param) {
  param.setAttribute("saveValueOnly", false);
}

// Helper function to parse command value
function parseCommandValue(commandLower, args) {
  var valueIndex = FADER_COMMANDS[commandLower] ? 2 : 1;
  return parseFloat(args[valueIndex]);
}

// Helper function to process permanent state changes
function processPermanentStateChange(commandLower, value, sequenceState) {
  var commandConfig = PERMANENT_COMMANDS[commandLower];
  if (!commandConfig) return false;

  var newValue = commandConfig.setsTo;

  // Check if we should update based on command requirements
  if (commandConfig.requiresValueOne && value == 1) {
    sequenceState.permanent = newValue;
    return true;
  }

  if (commandConfig.requiresPositive && value > 0) {
    sequenceState.permanent = newValue;
    return true;
  }

  if (commandConfig.setsToValue !== undefined) {
    sequenceState.permanent = value > 0;
    return true;
  }

  return false;
}

// Helper function to process temporary modifiers
function processTemporaryModifier(commandLower, value, sequenceState) {
  var modifierType = TEMP_MODIFIERS[commandLower];
  if (!modifierType) return false;

  var isPositive = value > 0;
  if (modifierType === "positive") {
    sequenceState.tempPositive = isPositive;
  } else if (modifierType === "negative") {
    sequenceState.tempNegative = isPositive;
  }
  return true;
}

// Helper function to calculate final running state
function calculateFinalRunningState(sequenceState) {
  // Temporary modifiers take precedence over permanent state
  if (sequenceState.tempPositive) return true;
  if (sequenceState.tempNegative) return false;
  return sequenceState.permanent;
}

// Helper function to get the container of an object. If learning is enabled, the object and the
// command are learned first
function getOrLearnContainer(type, name, command, isFader) {
  var container = getObjectContainer(type, name);
  if (!local.parameters.learnFromOscInput.get()) return container;

  if (container == null) {
    container = createObjectContainer(type, name);
  }
  if (getLearnedParameter(container, command) == null) {
    learnNewParameter(container, type, command, isFader);
  }
  return container;
}

// Helper function to learn new parameters
function learnNewParameter(container, type, command, isFader) {
  lastLearnedTime = util.getTime(); // Before adding it, as a mapping can write to it right away
  var param;
  if (isFader) {
    param = container.addFloatParameter(command, command, 0, 0, 1);
  } else if (type == "sequences" || TEMP_MODIFIERS[command.toLowerCase()] !== undefined) {
    param = container.addBoolParameter(command, command, 0);
  } else {
    // Not every press is followed by a release, and a boolean would then miss the next press
    param = container.addTrigger(command, command);
  }

  var pair = SAME_NAME_COMMANDS[command];
  if (pair && getLearnedParameter(container, pair.sameNameAs) != null) {
    param.setName(command, pair.ownName);
  }

  saveWithProject(param);
  getKnownValues(param); // Notes when it was learned
}

// Helper function to keep the address of a user profile's Grand Master as the description of its
// value. It has the number of the user profile, and the description is saved with the project
function keepAddress(param, address) {
  if (param != null && param.getAttribute("description") != address) {
    param.setAttribute("description", address);
  }
}

// Helper function to process existing parameters
function processExistingParameters(container, command, args, isFader, range) {
  var param = getLearnedParameter(container, command);
  if (param == null || args.length < 2) return;

  // Any text after the value, such as the sequence or cue name, is not used
  if (isFader && args.length >= 3) {
    // Fader commands: FaderMaster 3 99.5, FaderSpeed 3 50.0, etc.
    applyReceivedValue(param, parseAndScaleFaderValue(args[2], range));
  } else if (!param.isParameter()) {
    // A Trigger fires when its button is pressed, not when it is released
    if (args[1] > 0) fireReceivedTrigger(param);
  } else {
    // Button commands: Off 1, Flash 1, Go+ 1, etc.
    applyReceivedValue(param, args[1]);
  }
}

// Helper function to get the values grandMA3 is known to have had. They are kept on the
// parameter, in lists of a fixed size, because a list is not safe to read on one thread
// while another adds to it
function getKnownValues(param) {
  if (param.knownValues === undefined) {
    var known = {
      latest: null, values: [], times: [], next: 0, learnedTime: lastLearnedTime, firedTime: 0
    };
    for (var i = 0; i < ECHO_COUNT; i++) {
      known.values.push(-1);
      known.times.push(0);
    }
    param.knownValues = known;
  }
  return param.knownValues;
}

// Helper function to check if grandMA3 has a value, or sent it a moment ago
function isKnownValue(known, value) {
  if (value == known.latest) return true;

  for (var i = 0; i < ECHO_COUNT; i++) {
    if (value == known.values[i] && isWithinSeconds(known.times[i], ECHO_SECONDS)) return true;
  }
  return false;
}

// Helper function to check if a time was less than this many seconds ago. It compares the
// distance, because util.getTime() can reset to 0 after some time.
function isWithinSeconds(time, seconds) {
  return Math.abs(util.getTime() - time) < seconds;
}

// Helper function to apply a value received from grandMA3. It is remembered first, because
// set() makes moduleValueChanged run on another thread, possibly right away
function applyReceivedValue(param, receivedValue) {
  var known = getKnownValues(param);
  known.values[known.next] = receivedValue;
  known.times[known.next] = util.getTime();
  known.next = (known.next + 1) % ECHO_COUNT;
  known.latest = receivedValue;
  param.set(receivedValue);
}

// Helper function to fire a Trigger for a button pressed in grandMA3. The time is recorded first, so
// anything that fires it again in response is sent back
function fireReceivedTrigger(param) {
  getKnownValues(param).firedTime = util.getTime();
  param.trigger();
}

// Learn and update the values of a group, a world or a master
function processObject(type, name, address, args) {
  if (name == null) return; // Not an object that can be learned

  var command = args[0];
  var isFader = command.toLowerCase().indexOf("fader") == 0;
  var container = getOrLearnContainer(type, name, command, isFader);
  if (container == null) return;

  if (USER_GRAND_MASTERS.indexOf(name) != -1) {
    keepAddress(getLearnedParameter(container, command), address);
  }
  processExistingParameters(container, command, args, isFader, local.parameters.faderRange.get());
}

function processSequence(sequence, args) {
  var range = local.parameters.faderRange.get();
  var command = args[0];
  var commandLower = command.toLowerCase();
  var isFader = commandLower.indexOf("fader") == 0;
  var sequence_container = getOrLearnContainer("sequences", sequence, command, isFader);

  // Exit if no container exists
  if (sequence_container == null) {
    return;
  }

  // Get Running parameter and initialize sequence state
  var runningParam = getRunningParameter(sequence, sequence_container);
  var sequenceState = initializeSequenceState(sequence, runningParam);

  // Process running state based on command
  var value = parseCommandValue(commandLower, args);

  // Handle permanent state changes
  processPermanentStateChange(commandLower, value, sequenceState);

  // Handle temporary modifiers
  processTemporaryModifier(commandLower, value, sequenceState);

  // Calculate and update final running state
  var finalRunningState = calculateFinalRunningState(sequenceState);
  if (runningParam && typeof runningParam.set === 'function') {
    runningParam.set(finalRunningState);
  }

  // Process existing parameters
  processExistingParameters(sequence_container, command, args, isFader, range);
}