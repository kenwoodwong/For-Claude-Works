# Moss Newt: battle motion design

How every battle event maps to a motion, for the card battle demo and the v4.4 AR viewer.
The game plays a clip from the .glb when the file has one with a matching name.
When it does not, the game adds the motion itself (procedural: whole-body moves plus bone turns).
So Grok can replace the added moves one at a time, by exporting clips with these names.

Model facing: +Z forward, +Y up, feet on the ground (glTF default). If the model faces another way,
"Turn model 90°" in the Move lab fixes it.

## Clip names the game looks for

| Action | Clip names that count (any match, case does not matter) | Loop |
|---|---|---|
| idle | idle, breath, stand | loop |
| walk | walk, run, move, step (a file with one unnamed clip: that clip) | loop |
| pounce | pounce, jump, leap | once |
| snap | snap, bite | once |
| feint | feint, fake | once |
| guard | guard, block, defence, defense | once, holds last frame |
| dodge | dodge, evade, hop | once |
| counter | counter, tail_whip, tail_swipe, spin | once |
| hit | hit, hurt, damage, flinch | once |
| ko | ko, die, death, faint, defeat | once, holds last frame |
| win | win, victory, cheer, happy | once |

## When each action plays, and what the added version does

Times are seconds. "Body" moves are done by the game for every creature; "bones" are only for a rigged model.
The game finds bones by name: head (or neck), tail (up to 4), left and right arm, left and right leg.
If names give no left or right, it uses the side the bone sits on.

| Action | When in a turn | Length | Body | Bones (added version) |
|---|---|---|---|---|
| idle | all the time when nothing else plays | loop | slow breathing, small sway | head looks around a little, tail sways, arms drift |
| walk | moving across the table (return after an attack, Move lab) | loop, speed follows movement | | legs swing in turn, arms counter-swing, tail sways |
| windup | before every attack | 0.12 to 0.28 | crouch (squash) | head down, tail up, arms pulled back |
| pounce | attack, 30 damage | 0.36 | big leap arc, leans forward 0.35 rad | arms reach forward, head up in the air then down on landing, legs tuck |
| snap | attack, 22 damage | 0.20 | short low dash, leans 0.3 rad | two quick head bites, arms tucked |
| feint | attack, 16 damage | fake 0.16 + pause 0.12 + 0.26 | first step turned 0.45 rad aside, then the real dart | head looks aside, arms up a little, tail swings the other way |
| guard | defence | held until the hit lands | crouches a little, shield bubble | arms up and forward across the face, head tucked, tail curls |
| dodge | defence | 0.32 | hops sideways and rolls 0.4 rad away | head turns away, tail swings, arms out for balance |
| counter | defence | 0.20 dash | full 360 degree spin (tail whip) | tail whips round, arms out |
| hit | taking damage | 0.55 | knocked back, leans back 0.3 rad, white flash | head snaps back, arms flail up, tail lifts |
| ko | HP reaches 0 | 1.1 | wobbles, then topples onto its side and dims (UI option: or dissolves into points) | head droops, arms and tail go limp |
| win | result screen, winner | 1.3 | two happy hops | arms up, head up, tail wags |

## Notes for the real clips

- Root motion: keep the creature in place in the clip. The game moves it across the table itself.
- Keep clips short (pounce, snap, feint under 0.5 s). The game stretches nothing.
- guard and ko should end on a pose that can be held.
- Separate arms from the body in the mesh (the low poly brief already asks for this), or arm moves will pull the body.
- One clip per action in one .glb is enough. Under 10 MB lets Claude read it straight from Drive.
