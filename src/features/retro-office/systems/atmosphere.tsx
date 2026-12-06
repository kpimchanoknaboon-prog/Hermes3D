"use client";

// Atmosphere and cinematic rendering systems for the immersive office:
// image-based lighting from a bundled CC0 HDRI sky, a physically-plausible
// sun rig with soft shadows, depth fog, a slow daylight drift, exterior
// grounds (plaza apron, lawn, trees), drifting dust motes, and the
// post-processing chain (ambient occlusion, bloom, vignette, filmic tone
// mapping, SMAA, follow-cam depth of field).

import { useFrame } from "@react-three/fiber";
import {
  Bloom,
  DepthOfField,
  EffectComposer,
  N8AO,
  SMAA,
  ToneMapping,
} from "@react-three/postprocessing";
import type { DepthOfFieldEffect } from "postprocessing";
import { ToneMappingMode } from "postprocessing";
import { useRef, type MutableRefObject } from "react";
import * as THREE from "three";
import type { GraphicsQualityConfig } from "@/features/retro-office/core/graphicsQuality";

export const OFFICE_ENVIRONMENT_HDR = "/office-assets/env/office_env_1k.hdr";

/**
 * Keeps the depth-of-field focus locked on the followed agent by measuring
 * the camera-to-focus-point distance each frame.
 */
function FollowFocusUpdater({
  dofRef,
  focusPointRef,
}: {
  dofRef: MutableRefObject<DepthOfFieldEffect | null>;
  focusPointRef: MutableRefObject<THREE.Vector3>;
}) {
  useFrame(({ camera }) => {
    const dof = dofRef.current;
    if (!dof) return;
    const distance = camera.position.distanceTo(focusPointRef.current);
    dof.cocMaterial.worldFocusDistance = distance;
  });
  return null;
}

export function ScenePostFx({
  config,
  followActive,
  followFocusPointRef,
}: {
  config: GraphicsQualityConfig;
  followActive: boolean;
  followFocusPointRef: MutableRefObject<THREE.Vector3>;
}) {
  const dofRef = useRef<DepthOfFieldEffect | null>(null);
  const showDof = followActive && config.followDepthOfField;

  // The Skeld always gets its bloom (only the brightest lamps glow) and
  // Neutral tone mapping, which keeps the model's own colours (AO, 3 Dec
  // 2026); the rest of the stack follows the quality setting.
  const full = config.postProcessing;

  // Low draws straight to the screen: no composer, no 4x MSAA buffers, no
  // bloom. The renderer's own antialiasing and Neutral tone mapping still
  // apply, so phones and tablets stay smooth (AO, 6 Dec 2026).
  if (!full) return null;

  return (
    <>
      {showDof && full ? (
        <FollowFocusUpdater dofRef={dofRef} focusPointRef={followFocusPointRef} />
      ) : null}
      {/* The Skeld: 4x MSAA, so edges are smooth (AO, 3 Dec 2026). */}
      <EffectComposer multisampling={4}>
        {full && config.ambientOcclusion ? (
          <N8AO
            halfRes
            depthAwareUpsampling
            quality={config.aoQuality}
            aoRadius={0.5}
            distanceFalloff={0.8}
            intensity={2.4}
          />
        ) : (
          <></>
        )}
        {(
          <Bloom mipmapBlur intensity={0.7} luminanceThreshold={0.9} luminanceSmoothing={0.1} radius={0.6} />
        )}
        {showDof && full ? (
          <DepthOfField
            ref={dofRef}
            worldFocusDistance={2.2}
            worldFocusRange={1.6}
            bokehScale={4}
            focalLength={0.06}
          />
        ) : (
          <></>
        )}
        {<></>}
        <ToneMapping mode={ToneMappingMode.NEUTRAL} />
        {full && config.smaa ? <SMAA /> : <></>}
      </EffectComposer>
    </>
  );
}
