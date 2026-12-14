# OpenFacial robot

Try facial motion on an expressive 3D robot head with a moving neck. Mirror a webcam or a video, inspect individual controls, then replay the same movement through the face, muscles, skull and neck views.

**[Open the camera app](https://phattara55.github.io/OpenFacial-robot/)** · [Run locally](#run-locally) · [How motion works](docs/motion.md) · [Control map](model/muscle-map.csv)

![The synthetic motion demo showing the animated point cloud, robot head and live controls](docs/face-mirror.jpg)

## Try a movement

1. The page starts with a scripted demo. Pause it and drag the timeline to inspect a shape.
2. Select **Start camera** and allow video access, or choose **Open video** and select a clip your browser can decode. Use one face in even light.
3. For the camera, face forward with your mouth relaxed and eyes open. Hold still for a second and select **Set neutral**. For a file, start with the face looking straight ahead. The first valid frame sets the head reference.
4. Try a smile, a slow blink and “ah, ee, oo”. Turn or tilt your head. Use **Guided test** for seven prompts. The test looks for changes in the incoming signals.
5. Drag the 3D head to orbit, zoom with a wheel or pinch, or expand the two views. **35 channels** shows the individual controls. Turn **Follow** off to isolate facial motion.
6. Choose **Record motion**, then stop it. Open **Takes** to replay, export or reopen a CSV. Select **Stop camera** when finished.

On a computer, select **Open on phone** and scan the QR code, or open the HTTPS app link directly on your phone. The phone runs its own session. The QR code contains only the public URL. For an iPhone, try Safari and the front camera.

Use a current browser with WebGL 2 and graphics acceleration. Camera access needs browser permission and a [secure context such as HTTPS or localhost](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia). If 3D fails, the app switches to a simplified motion diagram.

| Muscles | Skull | Neck |
| :---: | :---: | :---: |
| ![Tendon and pad motion](docs/muscles.jpg) | ![Orbital assemblies and moving jaw](docs/skull.jpg) | ![Three-axis bench neck](docs/neck.jpg) |

## What stays on the device

The demo is synthetic. It uses the robot mesh and scripted poses. No webcam access is requested until you start the camera or a camera test.

The app loads its own assets from the host. Camera and video modes also request one [versioned face tracking model](https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task) from Google unless you choose offline mode. The app checks its SHA-256 digest before inference. These hosts receive the ordinary network requests for those files.

The app processes frames in the browser. It has no upload endpoint, telemetry, microphone request, account or external inference API. A take contains time, tracking state and 35 motion values. Camera pixels, sound and raw landmarks are excluded. Takes last up to two minutes each and live in the current tab until you export them. Treat exported motion as personal data. Stop releases the input tracks. Leaving a camera tab hidden for 15 seconds also releases the camera when the browser runs its timer or on return.

## Run locally

Use Python 3.10 or newer. The preview server uses the standard library. The generated model and browser libraries are included. No npm install or Python packages are needed for viewing.

~~~sh
git clone https://github.com/Phattara55/OpenFacial-robot.git
cd OpenFacial-robot
python serve.py
~~~

On Windows you can also double-click **Start OpenFacial.cmd** after extracting the repository. The server binds only to this computer. Use the URL printed in the terminal. Stop it with Ctrl+C.

### Offline camera use

Download the [Face Landmarker model](https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task) once and place it at **vendor/face_landmarker.task**. The model belongs to its provider and is excluded from Git. Run the following command to use only local files.

~~~sh
python serve.py --offline
~~~

The URL must include **?offline**. The expected SHA-256 is **64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff**.

## Scope

This is a simulation and a camera test bench. The 32 face controls and three neck axes are estimated targets. They do not measure biological muscles, force, skin stress or servo travel. The skin uses an approximate deformation model. The demo does not establish a 1:1 match with a human. No motor output, robot SDK, manufacturer-specific mounting clearance or ready-to-print certification is included.

See [motion and model development](docs/motion.md) for the mapping, CSV format, tests, rebuilding and limitations. [Third-party notices](THIRD_PARTY.md) cover the runtime dependencies.
