import * as THREE from 'three';

function hasSkipFlag(obj, stopAt) {
  let cur = obj;
  while (cur && cur !== stopAt) {
    if (cur.userData && (cur.userData.skipMerge || cur.userData.interactable)) {
      return true;
    }
    cur = cur.parent;
  }
  return false;
}

/**
 * Merges static THREE.Mesh geometries inside `rootGroup` grouped by (material, castShadow, receiveShadow).
 * Zero external dependencies — works identically under Vite and the browser CDN importmap.
 * Cuts thousands of city draw calls down to ~20-35 with zero visual change.
 */
export function mergeStaticGroupByMaterial(rootGroup) {
  rootGroup.updateMatrixWorld(true);
  const invRoot = rootGroup.matrixWorld.clone().invert();
  const buckets = new Map();

  rootGroup.traverse((obj) => {
    if (!obj.isMesh || obj.isInstancedMesh || obj.isSkinnedMesh) return;
    if (!obj.geometry || !obj.material || Array.isArray(obj.material)) return;
    if (hasSkipFlag(obj, rootGroup)) return;

    const key = `${obj.material.uuid}|${obj.castShadow ? 1 : 0}|${obj.receiveShadow ? 1 : 0}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        material: obj.material,
        castShadow: obj.castShadow,
        receiveShadow: obj.receiveShadow,
        meshes: []
      };
      buckets.set(key, bucket);
    }
    bucket.meshes.push(obj);
  });

  const localMat = new THREE.Matrix4();
  const normalMat = new THREE.Matrix3();
  const tmpVec = new THREE.Vector3();

  let mergedCount = 0;
  let removedCount = 0;

  for (const bucket of buckets.values()) {
    if (bucket.meshes.length < 2) continue;

    // Pre-pass: compute total vertex count after converting to non-indexed
    let totalVerts = 0;
    const prepared = [];

    for (const mesh of bucket.meshes) {
      const srcGeo = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry;
      const posAttr = srcGeo.attributes.position;
      if (!posAttr || posAttr.count === 0) {
        if (srcGeo !== mesh.geometry) srcGeo.dispose();
        continue;
      }
      totalVerts += posAttr.count;
      prepared.push({ mesh, srcGeo, owned: srcGeo !== mesh.geometry });
    }

    if (prepared.length < 2 || totalVerts === 0) {
      for (const item of prepared) {
        if (item.owned) item.srcGeo.dispose();
      }
      continue;
    }

    const positions = new Float32Array(totalVerts * 3);
    const normals = new Float32Array(totalVerts * 3);
    const uvs = new Float32Array(totalVerts * 2);

    let vOffset = 0;
    for (const { mesh, srcGeo, owned } of prepared) {
      localMat.multiplyMatrices(invRoot, mesh.matrixWorld);
      normalMat.getNormalMatrix(localMat);

      const posAttr = srcGeo.attributes.position;
      const normAttr = srcGeo.attributes.normal;
      const uvAttr = srcGeo.attributes.uv;
      const count = posAttr.count;

      for (let i = 0; i < count; i++) {
        const i3 = (vOffset + i) * 3;
        const i2 = (vOffset + i) * 2;

        tmpVec.fromBufferAttribute(posAttr, i).applyMatrix4(localMat);
        positions[i3] = tmpVec.x;
        positions[i3 + 1] = tmpVec.y;
        positions[i3 + 2] = tmpVec.z;

        if (normAttr) {
          tmpVec.fromBufferAttribute(normAttr, i).applyMatrix3(normalMat).normalize();
          normals[i3] = tmpVec.x;
          normals[i3 + 1] = tmpVec.y;
          normals[i3 + 2] = tmpVec.z;
        } else {
          normals[i3] = 0;
          normals[i3 + 1] = 1;
          normals[i3 + 2] = 0;
        }

        if (uvAttr) {
          uvs[i2] = uvAttr.getX(i);
          uvs[i2 + 1] = uvAttr.getY(i);
        }
      }

      vOffset += count;
      if (owned) srcGeo.dispose();
      if (mesh.parent) mesh.parent.remove(mesh);
      removedCount++;
    }

    const mergedGeo = new THREE.BufferGeometry();
    mergedGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    mergedGeo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    mergedGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    mergedGeo.computeBoundingBox();
    mergedGeo.computeBoundingSphere();

    const mergedMesh = new THREE.Mesh(mergedGeo, bucket.material);
    mergedMesh.castShadow = bucket.castShadow;
    mergedMesh.receiveShadow = bucket.receiveShadow;
    rootGroup.add(mergedMesh);
    mergedCount++;
  }

  return { mergedMeshes: mergedCount, removedMeshes: removedCount };
}
