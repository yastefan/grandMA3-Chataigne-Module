# grandMA3-Chataigne-Module

A Chataigne module to control grandMA3 via OSC

## Install

In Chataigne, choose _File > Community Modules Manager_ and install _grandMA3_. Then add _Software > grandMA3_ to your project.

To install it by hand, download the zip of a [release](https://github.com/yastefan/grandMA3-Chataigne-Module/releases) or of this repository, and put the unzipped folder in `Documents/Chataigne/modules`. Then choose _File > Reload Custom Modules_.

## Purpose

This Chataigne module facilitates the mapping of external sources to grandMA3 via the OSC interface. The faders and buttons of executors as well as directly of sequences can be changed. Of course there is also a function to send commands (cmd) to grandMA3. For all those who only use an onPC node there is the possibility to toggle "blind" and "freeze" and display the status for example on a midi controller.

## Features

The following functions are implemented in the plugin:

- Executor
    - Move Executor Fader
    - Push Executor Button
    - Turn Executor Encoder
    - Change Executor Speedscale
    - [Add Executor to SyncList](#sync-executors)
    - [Sync Executors](#sync-executors)
- Sequence
    - Move Sequence Fader
    - Push Sequence Button
    - Track Sequence Running Status
- Group and World
    - [Track and Control Faders and Buttons](#groups-worlds--masters)
- Master
    - Move Master Fader
    - [Track and Control Faders and Buttons](#groups-worlds--masters)
- Speed
    - Move SpeedMaster Fader
    - [Move SpeedMaster BPM Fader](#bpm-faders)
- Programmer
    - Turn Encoder
    - Set Color
- Control
    - Send Command
    - Set Preview
    - Set Blind
    - Set Freeze
    - Show Gui
    - Show View

The range of functions depends on the interface. For the executor faders and buttons, the function is determined by GrandMA3 on the playback page. The sequence faders and buttons can take on any functionality. So it is possible for example to map "Swop", "Speed", "Flash" and "Learn" of a sequence without making a setting in GrandMA3.

## Usage

Activate OSC in grandMA3 in the "In & Out" menu. The OSC input must be activated globally (top right) and an input source must be created. The screenshot shows a simple configuration as an example.

![screenshot](https://github.com/yastefan/grandMA3-Chataigne-Module/blob/main/screenshot.png)

## Compatibility

grandMA3 2.5 changed the OSC syntax for sequences. A **Compatibility** dropdown is now in the module Parameters list so you can choose **2.5+** or **2.2 – 2.4**.

**2.5+ is the default.** If you are still on grandMA3 2.2–2.4, switch that dropdown or sequence control will not hit the right objects. This is a potentially breaking change if you update the module while running older than 2.5.

This module requires grandMA3 **2.2 or later**, because 2.2 changed the OSC addresses. It was tested with 2.4 and 2.5.

**Move Master Fader** did not move the right master for _Blind_, _SoundOut_, _SoundIn_ and _SoundFade_. _Highlite_, _Lowlight_, _Solo_, _Blind_ and the program and executor masters must be moved with commands, so _Receive Command_ must be on in grandMA3's OSC settings.

The Grand Masters _Speed_ and _ProgramSpeed_ do nothing and are only listed for older projects. grandMA3 1.9 removed _ProgramSpeed_ and took _Speed_ out of its menus, and 2.3 renamed _Speed_ to _Reserved_. **Move Master BPM Fader** only worked with those two and has been removed. Use **Move SpeedMaster BPM Fader** instead.

## Encoder

After the first feedback, it becomes clear that the encoder functionality is more important than I would have thought at first. I bought a MidiFighter Twister to test the functions. Since the mapping was too cumbersome for me, I wrote another [Chataigne module](https://github.com/yastefan/MidiEncoder-Chataigne-Module) that facilitates the mapping for endless encoders like in the MidiFighter.  
If you want other endless encoders supported, feel free to adapt the code and send it back to the project. This is the only way to create a good plugin. Unfortunately, I don't have another midi controller with endless encoders at my disposal and therefore can't do that.

## BPM Faders

The BPM faders allow to send BPM values (beats per minute) to SpeedMasters instead of values between 0 and 100%. This allows speeds in grandMA3 to be synchronized with external sources as:

- Ableton Link
- Midiclock
- CDJs/XDJs (via [BeatLinkTrigger](https://github.com/Deep-Symmetry/beat-link-trigger))
- Resolume

## Sync Executors

GrandMA3 sequences do not know a beat grid and are therefore difficult to synchronize with Resolume, Ableton or CDJs without further tools. In this plugin there are the functions **Add Executor to SyncList** and **Sync Executors** to enable synchronization to beats.  
**Add Executor to SyncList** Adds an executor to a list of executors to be synchronized. **Sync Executors** then restarts all executors on that list. Typically, Sync Executors is mapped to the beat signal, for example the **new Bar trigger** from Ableton Link. This way you can realize, for example, that dimmer phasers always have their maximum brightness on the kick.  On [freudundlight.de](https://freudundlight.de/Beat-Sync/) you can find an explanation of how you can use this function to realise a beat synchronisation between Pioneer CDJs and grandMA3.

## Sequence Feedback from grandMA3

When _OSC Input_ is configured and enabled, this plugin has the ability to read
and track various parameters of sequences as they are acted upon in grandMA3.

### Setup

Ensure that _OSC Input_ parameter is enabled and that MA3 has an _In & Out_
line configured for `Send` and `Send Command` to Chataigne's IP and _Local Port_.

### Learning & Tracking

This plugin can listen for commands and changes to MA3 sequences, allowing you
to create actions, mappings, and other workflows when -- for example -- a sequence
fires, stops, its master fader changes, etc.

In order for Chataigne to know about sequences in your show and their various
parameters, you first need to teach it. Switch on _Learn from oscInput_ in the
plugin parameters and fire a sequence event, such as a _Go+_, _Temp_, _Flash_, etc.
The plugin's _Values_ will now contain a _Sequences_ container with your sequence
number and the command that you triggered (and any associated values).

You only need to use _Learn from oscInput_ during this training phase. As long
as _OSC Input_ is enabled and the plugin instance knows about your sequences,
it will continue to receive and update whenever MA3 sends an OSC event.

Learned values are saved with your Chataigne project. Projects saved with an older
version of this plugin did not keep them, so those need to be taught once more and
saved again.

To remove a sequence you no longer need, click the remove button next to it in the
plugin's _Values_ (this cannot be undone). _Clear Values_ in the plugin parameters
removes everything, including the _Control_ and _Startshow_ values, which come back
when you reopen the project.

The plugin features a special parameter in each sequence's value container
called _Running_. As long as the plugin has simply learned about the existence
of a sequence, it will attempt to track and follow any changes from MA3 (e.g.
_Go+_, _Temp_, _Flash_, _Black_, _Swop_, fader movements, and so on) -- regardless
of whether those parameters were added in the learning phase. If the plugin
believes your sequence is on/running, the _Running_ value will be `true`,
and `false` when off/stopped. This can be especially useful in mapping sequences
to status indicators.

### Groups, Worlds & Masters

These are learned in the same way, and their values work in both directions.

- Buttons are triggers, except those you hold, such as _Flash_ or _Black_.
- _Blind_, _ExecutorTime_ and _ExecutorXFade_ cannot be learned, because grandMA3 sends
  the same message for all three.
- The _World_ master is learned as the selected world, e.g. _Worlds_ > _1_.
- If a sequence shows up as a group, check the **Compatibility** setting.

## Boothmate

If you run grandMA3 in a club, [Boothmate](https://github.com/yastefan/boothmate) might be interesting: a small standalone companion that syncs grandMA3 to CDJs (Pro DJ Link) and Ableton Link and maps MIDI controllers with LED feedback. For everything beyond that, Chataigne and this module remain the more flexible choice.
