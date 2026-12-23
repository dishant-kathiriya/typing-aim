# Typing Racer 3D — Asset Attribution & Licenses

All 3D models, PBR textures, and HDRI environment maps under `assets/racer/` are bundled locally inside the extension (zero external CDN or network requests).

## 1. Player Sports Car (`CarConcept.glb`)
- **Source:** Khronos Group `glTF-Sample-Assets` — `Models/CarConcept` (`https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept`)
- **License:** **Creative Commons Attribution 4.0 International (CC BY 4.0)** — © 2024 Darmstadt Graphics Group GmbH (Model and textures by Eric Chadwick). Original base model by Unity Fan (CC0).
- **Modifications:** This model was modified from the original for use in Typing Aim:
  - **Compressed:** Resized textures to max 1024px WebP and applied Meshopt geometry compression via `@gltf-transform/cli` (`--texture-size 1024 --texture-compress webp --compress meshopt`), decoded locally via Three.js `MeshoptDecoder`.
  - **Logos hidden:** Khronos, 3D Commerce, and license-plate logo/decal meshes and materials are hidden/replaced at runtime so no third-party logos appear on any car.
  - **Rival cars recolored:** Cloned rival instances have their primary body paint material recolored to distinct metallic colors.
- **Trademark & Logo Notice (`LicenseRef-LegalMark-Khronos.txt`):**
  - © 2015, 2017 Khronos Group — Khronos and 3D Commerce logos incorporated in the model are owned by The Khronos Group and used by permission in accordance with the Legal Mark Usage Guidelines at `https://www.khronos.org/`.
  - Use of this model does not confer any usage rights on the Khronos or 3D Commerce marks outside the model itself.

## 2. Night City Environment HDRI (`modern_buildings_night_1k.hdr`)
- **Source:** Poly Haven — `modern_buildings_night` (1K `.hdr`) (`https://polyhaven.com/a/modern_buildings_night`)
- **License:** **CC0 1.0 Universal (Public Domain)** — No attribution required.

## 3. PBR Asphalt Road Textures (`textures/asphalt_*_1k.jpg`)
- **Source:** Poly Haven — `asphalt_02` (1K Diffuse, OpenGL Normal `nor_gl`, Roughness) (`https://polyhaven.com/a/asphalt_02`)
- **License:** **CC0 1.0 Universal (Public Domain)** — No attribution required.
