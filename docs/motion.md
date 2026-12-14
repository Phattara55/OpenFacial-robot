# Motion and model development

## From a frame to the head

1. The browser reads a camera track with audio disabled, or decodes a local video URL. It downsizes only the tracker input. The long side is capped at 704 pixels during acquisition and 448 pixels for a close face. A worker accepts one frame at a time. A main-thread path is available on browsers without the worker features. The live fps figure counts tracker results received over the last second. The render and recording rates can differ.
2. [MediaPipe Face Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker/web_js) supplies points, expression weights and a facial transformation matrix for one face. The overlay shows a selection of the 478 points. Lip opening and width are normalized by eye span. The first valid orientation becomes the head origin.
3. [Mapping](../mirror/mapping.mjs) and [kinematics](../kinematics.mjs) combine the expression weights and mouth geometry, compensate for a neutral sample and smooth the targets. Separate left and right values preserve asymmetric motion. Opposing pulls have priority rules. After face loss the simulated head settles back to rest.
4. [Stage](../stage.mjs) applies the jaw hinge, eyeball gimbals, lids and 25 displacement fields. [Skin corrections](../release.mjs) help close the lip seam, gather the mouth and adjust folds. The [muscle map](../model/muscle-map.csv) names each mechanical analogue and its intended action. These are nominal design values.
5. The [neck](../neck.mjs) turns about Z, nods about X and tilts about Y. The visual linkage uses a yaw base and two coupled crank and rod solutions. Its normalized angles span ±30°, ±14° and ±13° respectively. [Neck geometry](../assets/neck.json) names the moving parts.

Robot coordinates are in millimetres with X toward its left, −Y forward and Z up. The glTF files use metres. In this repository left and right refer to the robot's own sides. Mirroring flips the displayed images together. It leaves the channel names and exported values unchanged.

## Motion files

The app exports UTF-8 comma-separated rows. The first row holds exact field names. Use one of the app's exports as a header template.

| Columns | Meaning |
| --- | --- |
| 1 | Integer elapsed milliseconds, strictly increasing |
| 2 | Tracking flag, 1 for tracked or simulated and 0 for a missing face |
| 3–18 | First 16 channels from the A group of the [layout](../assets/layout.json) |
| 19–34 | Next 16 channels from the B group |
| 35–37 | Normalized yaw, nod and tilt |

Values are in [0, 1]. Rest is 0.5 for eye direction and neck axes, 0 elsewhere. The 35 values describe a simulated pose. The channel identifiers reflect the mechanical layout. The browser never treats them as direct motor commands.

In an imported take, a missing face maps to neutral. The parser rejects unknown headers, non-numeric fields, out-of-range values, non-increasing times, more than 12,000 frames and timestamps beyond 300,000 ms. The UI accepts two or more frames and files up to 8 MB. Recording stops at 120 s. Export your takes before refreshing.

## Synthetic demo

[demo.mjs](../mirror/demo.mjs) produces a 14-second loop with poses sampled at 30 Hz. The dots use the deforming robot surface. They illustrate geometry and do not represent tracked camera points. Live and video input use the actual landmark overlay. The diagram for a CSV replay is drawn from the saved controls alone.

## Tests

Run the dependency-free JavaScript tests with a recent Node.js installation.

~~~sh
node --test test/motion.test.mjs
~~~

The tests cover asset dimensions, channel ranges, opposing pulls, the demo loop, CSV validation, centering, tracking loss, guided movement prompts and corner poses of the coupled linkage.

To check interaction, start the preview, open the demo and switch through all four views. Try denying or cancelling camera access and confirm you can return to the demo. Try a local video, pause it, seek and compare the motion bars. Record a short camera take, export and reimport it, then verify that Replay releases the camera. Check the browser's network log for static GET requests only.

## Rebuild the visualization

Only needed to change geometry. The included files were built with Python 3.13. Use an isolated environment with the [model requirements](../model/requirements.txt).

~~~sh
python -m venv .venv
# Activate the environment for your platform before the next commands.
python -m pip install -r model/requirements.txt
python model/build.py
node --test test/motion.test.mjs
~~~

The build replaces the generated models, metadata, displacement table and muscle map. A cache stays under the ignored .model-cache directory. The analytic [front shell](../model/face.py) and [skull](../model/s32_skull.py) share an eye and lip coordinate system. [Tissue preprocessing](../model/s32_tissue.py) uses regularized equilibrium on a triangulated surface with attachment points. The normalized lookup is sampled every 0.5 mm. Final shading, shape corrections, the rear enclosure and cosmetic details live in the viewer.

The model has no measured modulus, glue or friction data. It does not simulate contact pressure, collisions or fatigue. Speech movements follow visible lips and jaw. Sound, tongue articulation and phoneme recognition are outside this preview.
