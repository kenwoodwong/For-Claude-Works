# AR Card Battle Demo (phone, 2 players, 3 rounds)

Two players share one phone (hot-seat). Open index.html in portrait.
Each player picks a different card on the title screen, then tap Start battle.

Each round, Player 1 attacks once and Player 2 attacks once:
1. Attacker picks Pounce / Snap / Feint in secret (the other player looks away).
2. A full-screen "Pass the phone" curtain hides the pick until the defender taps Ready.
3. Defender picks Guard / Dodge / Counter within 8 s (no pick = Guard).
4. Both watch the exchange; the moves are revealed.
The phone is then already with the next attacker, so there is one hand-off per turn.
After round 3 (or a KO) the result screen shows the winner, a round log, Rematch and Change cards.

Files
- js/battle-engine.js  pure rules, no DOM. All rules in BATTLE_CONFIG, each marked owner / suggested.
                       createBattle() -> state, chooseAttack(move), chooseDefence(move|null). Works in Node (module.exports).
- js/creatures.js      three original demo creatures, sampled into coloured points (stand-in for v4.4 holo.txt assets).
- js/scene.js          fake "cards on table" scene: perspective table, cards, point-cloud creatures, lunge / hit / guard / dodge / counter / KO.
- js/app.js            screens, buttons, hot-seat turn order and the pass-the-phone curtain.
- js/ar-tracker.js     card tracking maths, no DOM (window.CardAR, also module.exports):
                       homography4, poseFromCorners(corners TL,TR,BR,BL, cardW, cardH, K) -> {R, t, K}, projectCard(pose, X, Y, Z),
                       guessK(w, h), findCardQuad(cv, rgbaMat) for one photo, createTracker(cv) -> setReference(gray), track(gray) (ORB + RANSAC homography).
- js/ar-mode.js        AR screens: live camera (lock the card, then track every frame) and photo (find the card in one picture, or tap its 4 corners).
                       Loads OpenCV.js (about 10 MB) from jsDelivr only when AR is first used.
- js/model-rig.js     3D creature from a rigged .glb (window.CardModel). three.js 0.170 (jsDelivr) loads it and draws the real
                       mesh with the file's own materials and textures, in one shared WebGL renderer (room light, a key light,
                       neutral tone mapping). scene.js lays that picture into its 2D canvas with a soft contact shadow.
                       Clips in the file are used by name, the battle moves it lacks are added on the bones.
                       load(arrayBuffer, {facing}) -> rig with report; rig.draw(mon, dt, now, view) poses and renders.
                       view.M is the creature frame -> camera matrix and view.K the camera's pixel intrinsics, so the same call
                       works for the table camera and for the card pose in AR. Without WebGL it falls back to a point cloud.
                       Handles Draco and meshopt compressed files.
- MOTIONS.md           the battle motion design: which action plays when, and the clip names a .glb can use to replace the added moves.
- js/ui-options.js     "UI options" panel: 10 groups of 2 to 3 looks each, saved on the phone, applied live. "Copy my picks" copies the choices as text.

Porting to v4.4: keep battle-engine.js as is; drive the existing whole-body lunge + glow from the result object
(result.attacker / defender = p1 | p2, result.outcome = hit | guarded | guardBroken | dodged | countered | counterFailed, result.damage, result.reflect).
On two pairs of glasses the curtain is not needed: each player picks on their own device.

AR (the whole duel on your table)
- While the camera looks for the card, the duel mat already lies on the table (at a typical phone angle) with
  Player 1's slot glowing and "PLACE YOUR CARD HERE". Lay the card flat in it, long side pointing away. The page finds
  it by itself (no tap needed; "Lock card in the box" still works), the mat glides onto the real card, and Player 1's creature pops up on the real card, Player 2's on a virtual card across
  the mat, and a floating panel behind the far card shows both HP and the round. The whole battle then plays on the table.
- Live camera: "AR duel on your table (camera)". The page tracks the card every frame; if it leaves the view the duel
  fades out and a hint asks to point back at it.
- Inside Claude the page frame is not allowed to open the camera, so live AR only works when these same files are opened
  from an https website (any static host). Inside Claude use "AR duel (photo)": the card is found in a photo
  (or tap its 4 corners) and the duel is drawn on that still picture.
- "Change model" (top left, from the card-slot screen and all through the duel) loads another .glb from the phone.
  Before the card lands, that model is the one that pops up. Mid-duel the creature changes on the spot with a small pop;
  HP and the round stay as they are. If a move is playing, the change waits for it to finish.
- Facing: a 3D model always squares up to the other creature. The flat built-in creatures turn most of the way, so
  they never go edge-on to the camera. "Turn 90°" (next to Change model) fixes a .glb whose file faces the wrong way.
- Level table: on the AR tap the page asks for the phone's motion sensor (iPhone shows "Motion & Orientation Access").
  With it, the tilt of the table comes from gravity and the card only gives its position and turn, so the far side of the
  mat and the HP panel stop wobbling (about 15x less in tests). The card also has to lie flat before it locks.
  Without the sensor it falls back to the camera alone.
- v11, from the Safari AR research notes:
  - Card pose from OpenCV's IPPE plane solve (solvePnP, SOLVEPNP_IPPE) instead of a homography: 2-3x less shake on its own.
  - With the motion sensor, smoothing happens in the room, not on the 4 corners: the card's turn and position are filtered
    there, and every screen frame re-draws them with the phone's newest orientation, so quick turns of the phone don't lag.
  - Camera frames are timed with requestVideoFrameCallback, and the delay between sensor and camera is learned while the
    phone turns.
  - The camera's zoom is not told to web pages: while the phone is still the page checks its guess against gravity once
    and corrects it if it is more than 6% off.
  - A frame that jumps too far is skipped; three in a row start the filter fresh.
  - The far card sits a little closer (2.3 card widths), so the far side wobbles less.
  - In tests the far side of the mat and the HP panel now shake about 0.3-0.5 px, down from 5-9 px in v9.
- Script tags carry ?v= so phones fetch new code after an update.
- Steadiness: between full feature matches the page follows the card's own texture frame to frame (optical flow),
  re-matches every 8 frames to stop drift, and smooths the corners with a One Euro filter (steady when still, quick when moving).
  In simulated frames with sensor noise, shake while still dropped from about 5 px to about 2 px (of 1080x1920).
- "Battle without AR" plays the same game on a drawn table.
- No card image is stored in the page; the reference is taken from the camera when the card is found.
- Card finding: edges, convex hull, then each side snapped to the outermost strong edge. Works for a dark card on a dark table.
- Tested only with simulated camera frames in Node (corner error 4 to 11 px of 1080x1920), not yet on a real phone.

Coordinates: card frame X right, Y down the card, Z into the table, card 1 unit wide (height 85/55).
Scene world (x, y up, z towards player 1) maps to card (x, z, -y).

3D model (.glb)
- Title screen: "3D model: load .glb" picks a model file from the phone. It becomes a fourth card ("Moss Newt" for a file
  whose name has "newt") and is kept on the phone (IndexedDB) for the next visit.
- "Move lab" plays each action on its own: Idle, Walk, Pounce, Snap, Feint, Guard, Dodge, Counter, Hit, KO, Win.
  Each button says whether the move comes from the file or is added by the game. "Turn model 90°" fixes a model that faces sideways.
- Tested with a small rigged test newt (walk clip only) and a 480,000-triangle mesh; not yet with Grok's moss_newt_walkcycle.glb.
- Mesh tests run headless (stack-gl, WebGL 1) with three 0.152, because three 0.170 skinning needs WebGL 2. The mesh matrix
  matches scene.project() to about 2 px on the card (the rest is the creature's breathing).

iPhone Safari has no way for a web page to detect the table surface itself (no WebXR there), so the mat waits at a
fixed angle until the card is seen. Real table detection would need Android Chrome (WebXR) or a native iOS app (ARKit).
