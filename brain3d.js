/* Kapòk — cerveau en 3D (three.js r128).
   KapokBrain.create(canvas, {night}) -> {setNight, dive, destroy}. */
(function(){
  "use strict";

  /* ---------- bruit simplex 3D (Gustavson) ---------- */
  var grad3 = [1,1,0,-1,1,0,1,-1,0,-1,-1,0,1,0,1,-1,0,1,1,0,-1,-1,0,-1,0,1,1,0,-1,1,0,1,-1,0,-1,-1];
  function makeNoise(seed){
    var p = new Uint8Array(256), perm = new Uint8Array(512), pm12 = new Uint8Array(512), s = seed || 1;
    for(var i=0;i<256;i++) p[i] = i;
    for(i=255;i>0;i--){ s = (s*16807) % 2147483647; var r = s % (i+1), t = p[i]; p[i] = p[r]; p[r] = t; }
    for(i=0;i<512;i++){ perm[i] = p[i & 255]; pm12[i] = perm[i] % 12; }
    var F3 = 1/3, G3 = 1/6;
    return function(x, y, z){
      var n0, n1, n2, n3, s = (x+y+z)*F3, i = Math.floor(x+s), j = Math.floor(y+s), k = Math.floor(z+s);
      var t = (i+j+k)*G3, x0 = x-(i-t), y0 = y-(j-t), z0 = z-(k-t), i1, j1, k1, i2, j2, k2;
      if(x0>=y0){ if(y0>=z0){i1=1;j1=0;k1=0;i2=1;j2=1;k2=0;} else if(x0>=z0){i1=1;j1=0;k1=0;i2=1;j2=0;k2=1;} else {i1=0;j1=0;k1=1;i2=1;j2=0;k2=1;} }
      else { if(y0<z0){i1=0;j1=0;k1=1;i2=0;j2=1;k2=1;} else if(x0<z0){i1=0;j1=1;k1=0;i2=0;j2=1;k2=1;} else {i1=0;j1=1;k1=0;i2=1;j2=1;k2=0;} }
      var x1=x0-i1+G3, y1=y0-j1+G3, z1=z0-k1+G3, x2=x0-i2+2*G3, y2=y0-j2+2*G3, z2=z0-k2+2*G3, x3=x0-1+3*G3, y3=y0-1+3*G3, z3=z0-1+3*G3;
      var ii = i & 255, jj = j & 255, kk = k & 255, g;
      var t0 = 0.6-x0*x0-y0*y0-z0*z0; if(t0<0) n0=0; else { g = pm12[ii+perm[jj+perm[kk]]]*3; t0*=t0; n0 = t0*t0*(grad3[g]*x0+grad3[g+1]*y0+grad3[g+2]*z0); }
      var t1 = 0.6-x1*x1-y1*y1-z1*z1; if(t1<0) n1=0; else { g = pm12[ii+i1+perm[jj+j1+perm[kk+k1]]]*3; t1*=t1; n1 = t1*t1*(grad3[g]*x1+grad3[g+1]*y1+grad3[g+2]*z1); }
      var t2 = 0.6-x2*x2-y2*y2-z2*z2; if(t2<0) n2=0; else { g = pm12[ii+i2+perm[jj+j2+perm[kk+k2]]]*3; t2*=t2; n2 = t2*t2*(grad3[g]*x2+grad3[g+1]*y2+grad3[g+2]*z2); }
      var t3 = 0.6-x3*x3-y3*y3-z3*z3; if(t3<0) n3=0; else { g = pm12[ii+1+perm[jj+1+perm[kk+1]]]*3; t3*=t3; n3 = t3*t3*(grad3[g]*x3+grad3[g+1]*y3+grad3[g+2]*z3); }
      return 32*(n0+n1+n2+n3);
    };
  }

  /* ---------- une sphère sans pôles ni couture (icosaèdre fusionné) ---------- */
  function sphereIndexed(detail){
    var g = new THREE.IcosahedronGeometry(1, detail), a = g.attributes.position.array, map = new Map(), pos = [], idx = [];
    for(var i=0;i<a.length;i+=3){
      var key = Math.round(a[i]*1e4) + "," + Math.round(a[i+1]*1e4) + "," + Math.round(a[i+2]*1e4), v = map.get(key);
      if(v === undefined){ v = pos.length/3; map.set(key, v); pos.push(a[i], a[i+1], a[i+2]); }
      idx.push(v);
    }
    g.dispose();
    return {pos: new Float32Array(pos), idx: idx};
  }
  function smooth(e0, e1, x){ var t = Math.min(1, Math.max(0, (x-e0)/(e1-e0))); return t*t*(3-2*t); }

  /* ---------- un hémisphère : forme, plis (gyri), sillons ----------
     Le motif des plis vient d'une réaction-diffusion calculée à l'avance (brain-data.js) :
     elle donne de longues bandes qui serpentent, de largeur régulière, comme de vrais gyri.
     Un sillon passe à chaque frontière entre deux bandes. */
  function decode(b64){ var s = atob(b64), a = new Uint8Array(s.length); for(var i=0;i<s.length;i++) a[i] = s.charCodeAt(i); return a; }
  function hemisphere(side){
    var data = window.KAPOK_BRAIN_DATA, detail = data ? data.detail : 64;
    var base = sphereIndexed(detail), n = base.pos.length/3, out = new Float32Array(n*3), crease = new Float32Array(n), vein = new Float32Array(n);
    var pat = data ? decode(side > 0 ? data.right : data.left) : null;
    var N = makeNoise(side > 0 ? 7 : 13), V = makeNoise(side > 0 ? 41 : 43);
    for(var i=0;i<n;i++){
      // coordonnées locales : la face interne est du côté x < 0, l'avant vers z > 0
      var x = base.pos[i*3], y = base.pos[i*3+1], z = base.pos[i*3+2];
      var med = x < 0;
      var bx = x*0.46, by = y*0.70, bz = z*0.98;
      if(med) bx *= 0.22;
      if(y < 0) by *= 0.74;
      if(z < 0){ bx *= 1 - 0.16*(-z); by *= 1 - 0.06*(-z); }      // lobe occipital plus étroit
      if(z > 0.45) by *= 1 - 0.10*(z-0.45);                       // front arrondi
      var lat = Math.max(0, x);
      var tl = Math.exp(-((z-0.10)*(z-0.10))/0.07) * Math.max(0, -y) * lat;
      by -= 0.22*tl;                                              // lobe temporal
      var cx = 0.30, px = bx + cx, py = by, pz = bz;
      var nx = px - cx, ny = py + 0.05, nz = pz, nl = Math.sqrt(nx*nx+ny*ny+nz*nz) || 1; nx/=nl; ny/=nl; nz/=nl;

      var g, c;
      if(pat){
        var pv = pat[i]/255;
        var e = Math.min(1, Math.abs(pv - 0.5)*2.1);              // 0 sur une frontière = fond du sillon
        g = Math.pow(e, 0.42);                                    // dessus des plis bien arrondi, sillon étroit
      } else {
        g = Math.pow(Math.abs(N(px*3.1, py*3.1, pz*3.1)), 0.5);
      }
      var amp = (med ? 0.45 : 1) * (0.75 + 0.45*(N(px*1.6 + 5, py*1.6, pz*1.6)*0.5 + 0.5));   // sillons plus ou moins profonds, comme un vrai cerveau
      var d = (0.05*(g - 0.78) + N(px*9, py*9, pz*9)*0.004)*amp;
      c = (1 - g)*amp;
      // scissure de Sylvius : sépare le lobe temporal, large et profonde
      var sy = -0.05 + 0.26*(z - 0.05) + 0.30*Math.pow(Math.max(0, -z + 0.05), 2) + 0.015*N(z*4, 1.7, 3.1);
      var syl = Math.exp(-Math.pow((y - sy)/0.04, 2)) * smooth(-0.30, 0.0, z) * (1 - smooth(0.50, 0.75, z)) * smooth(0.2, 0.65, lat);
      d -= 0.07*syl; c = Math.max(c, syl*0.8);
      // sillon central (Rolando)
      var rol = Math.exp(-Math.pow((z - (0.02 - 0.28*y + 0.025*N(y*5, 3.3, 0.7)))/0.024, 2)) * smooth(0.05, 0.5, y) * (med ? 0.15 : 1);
      d -= 0.034*rol; c = Math.max(c, rol*0.85);
      // vaisseaux à la surface (visibles de jour)
      var vv = Math.abs(V(px*2.2, py*2.2, pz*2.2)), vb = Math.abs(V(px*5 + 9, py*5, pz*5));
      vein[i] = Math.pow(Math.max(0, 1 - vv/0.04), 1.5) * 0.85 * (med ? 0 : 1) * (1 - c*0.5); vb = 0;
      if(vein[i] > 0) d += 0.004*vein[i];
      var wx = px + nx*d, wy = py + ny*d, wz = pz + nz*d;
      out[i*3] = side*wx; out[i*3+1] = wy; out[i*3+2] = wz;        // miroir pour l'hémisphère gauche
      crease[i] = Math.min(1, c);
    }
    var idx = base.idx;
    if(side < 0){ idx = idx.slice(); for(var t=0;t<idx.length;t+=3){ var tmp = idx[t+1]; idx[t+1] = idx[t+2]; idx[t+2] = tmp; } }   // garder les faces vers l'extérieur
    var g2 = geo(out, idx, crease);
    g2.setAttribute("vein", new THREE.BufferAttribute(vein, 1));
    return g2;
  }

  function cerebellum(){
    var base = sphereIndexed(28), n = base.pos.length/3, out = new Float32Array(n*3), crease = new Float32Array(n), N = makeNoise(5);
    for(var i=0;i<n;i++){
      var x = base.pos[i*3], y = base.pos[i*3+1], z = base.pos[i*3+2];
      var px = x*0.50, py = y*0.24, pz = z*0.30;
      var r = Math.abs(Math.sin(y*38 + N(x*2, y*2, z*2)*1.8 + z*3));
      var d = 0.012*(Math.pow(r, 0.6) - 0.6), nl = Math.sqrt(x*x+y*y+z*z);
      out[i*3] = px + x/nl*d; out[i*3+1] = py + y/nl*d - 0.40; out[i*3+2] = pz + z/nl*d - 0.66;
      crease[i] = 1 - Math.pow(r, 0.6);
    }
    var cg = geo(out, base.idx, crease);
    cg.setAttribute("vein", new THREE.BufferAttribute(new Float32Array(n), 1));
    return cg;
  }

  function geo(pos, idx, crease){
    var g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("crease", new THREE.BufferAttribute(crease, 1));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  /* ---------- matière : tissu clair le jour, plis lumineux la nuit ---------- */
  function material(){
    var m = new THREE.MeshPhysicalMaterial({color: 0xffffff, roughness: 0.48, metalness: 0.0, clearcoat: 0.35, clearcoatRoughness: 0.45});
    m.userData.u = {uVein: {value: 1}, uVeinColor: {value: new THREE.Color(0x8E2F35)}, uGlow: {value: 0}, uGlowColor: {value: new THREE.Color(0x4FE3B0)}, uBase: {value: new THREE.Color(0xE7CEC6)}, uDeep: {value: new THREE.Color(0x9B6E69)}};
    m.onBeforeCompile = function(sh){
      Object.assign(sh.uniforms, m.userData.u);
      sh.vertexShader = "attribute float crease;\nattribute float vein;\nvarying float vCrease;\nvarying float vVein;\n" + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvCrease = crease;\nvVein = vein;");
      sh.fragmentShader = "uniform float uGlow;\nuniform vec3 uGlowColor;\nuniform vec3 uBase;\nuniform vec3 uDeep;\nuniform float uVein;\nuniform vec3 uVeinColor;\nvarying float vCrease;\nvarying float vVein;\n" +
        sh.fragmentShader
          .replace("vec4 diffuseColor = vec4( diffuse, opacity );", "vec3 tissue = mix(uBase, uDeep, pow(smoothstep(0.05, 0.95, vCrease), 1.3));\ntissue = mix(tissue, uVeinColor, clamp(vVein, 0.0, 1.0) * uVein * 0.75);\nvec4 diffuseColor = vec4( tissue, opacity );")
          .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += uGlowColor * uGlow * pow(smoothstep(0.4, 0.98, vCrease), 1.8);");
    };
    return m;
  }

  function sparkTexture(){
    var c = document.createElement("canvas"); c.width = c.height = 64;
    var x = c.getContext("2d"), g = x.createRadialGradient(32,32,0,32,32,32);
    g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.25, "rgba(220,255,240,.9)"); g.addColorStop(1, "rgba(80,230,180,0)");
    x.fillStyle = g; x.fillRect(0,0,64,64);
    return new THREE.CanvasTexture(c);
  }

  function create(canvas, opts){
    opts = opts || {};
    var reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
    var renderer;
    try{ renderer = new THREE.WebGLRenderer({canvas: canvas, antialias: true, alpha: true}); }catch(e){ return null; }
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.outputEncoding = THREE.sRGBEncoding;
    var scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(32, 1, 0.05, 50);
    camera.position.set(0, 0.1, 3.3);

    var mat = material(), brain = new THREE.Group(), tilt = new THREE.Group();
    var L = new THREE.Mesh(hemisphere(-1), mat), R = new THREE.Mesh(hemisphere(1), mat), C = new THREE.Mesh(cerebellum(), mat);
    var stemGeo = new THREE.CylinderGeometry(0.11, 0.085, 0.5, 32, 1, true);
    stemGeo.setAttribute("crease", new THREE.BufferAttribute(new Float32Array(stemGeo.attributes.position.count).fill(0.15), 1));
    stemGeo.setAttribute("vein", new THREE.BufferAttribute(new Float32Array(stemGeo.attributes.position.count), 1));
    var stem = new THREE.Mesh(stemGeo, mat); stem.position.set(0, -0.52, -0.36); stem.rotation.x = 0.35;
    brain.add(L, R, C, stem); tilt.add(brain); scene.add(tilt);
    tilt.rotation.x = 0.12;

    // lumière : une clé chaude, un contre-jour, un fond doux
    var hemi = new THREE.HemisphereLight(0xffffff, 0x8a7a76, 0.75); scene.add(hemi);
    var key = new THREE.DirectionalLight(0xffffff, 1.15); key.position.set(2.5, 3, 3); scene.add(key);
    var rim = new THREE.DirectionalLight(0x9fffe0, 0.6); rim.position.set(-3, 1.5, -2.5); scene.add(rim);

    // étincelles qui courent à la surface
    var surf = [L, R].map(function(m){ return m.geometry.attributes.position.array; });
    var SP = reduce ? 0 : 34, spPos = new Float32Array(SP*3), sparks = [];
    function pickNear(arr, ax, ay, az){
      for(var t=0;t<40;t++){ var j = (Math.random()*(arr.length/3))|0, dx = arr[j*3]-ax, dy = arr[j*3+1]-ay, dz = arr[j*3+2]-az, dd = dx*dx+dy*dy+dz*dz;
        if(dd > 0.004 && dd < 0.05) return j; }
      return (Math.random()*(arr.length/3))|0;
    }
    function respawn(s, keep){
      var arr = surf[s.h], a = keep ? s.b : (Math.random()*(arr.length/3))|0;
      s.a = a; s.b = pickNear(arr, arr[a*3], arr[a*3+1], arr[a*3+2]); s.t = 0; s.sp = 0.6 + Math.random()*0.9;
    }
    for(var i=0;i<SP;i++){ var s = {h: i%2}; respawn(s); s.t = Math.random(); s.life = Math.random()*6; sparks.push(s); }
    var spGeo = new THREE.BufferGeometry(); spGeo.setAttribute("position", new THREE.BufferAttribute(spPos, 3));
    var spMat = new THREE.PointsMaterial({size: 0.075, map: sparkTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xffffff});
    var points = new THREE.Points(spGeo, spMat); brain.add(points);

    var night = !!opts.night, glowIdle = 0, glowTarget = 0, glow = 0, diving = 0, diveT = 0, spin = 0.12, drag = null, yaw = 0.95, pitch = 0;
    function setNight(on){
      night = on;
      var u = mat.userData.u;
      u.uVein.value = on ? 0 : 1;
      if(on){ u.uBase.value.set(0x1F3530); u.uDeep.value.set(0x040807); hemi.intensity = 0.45; key.intensity = 0.9; rim.intensity = 1.4; glowIdle = 0.45;
              spMat.color.set(0x9dffe0); spMat.blending = THREE.AdditiveBlending; spMat.size = 0.08; }
      else  { u.uBase.value.set(0xDDB3A8); u.uDeep.value.set(0x4A2321); hemi.intensity = 0.55; key.intensity = 1.25; rim.intensity = 0.5; glowIdle = 0.0;
              spMat.color.set(0x2FA07E); spMat.blending = THREE.NormalBlending; spMat.size = 0.07; }
      u.uBase.value.convertSRGBToLinear(); u.uDeep.value.convertSRGBToLinear(); u.uGlowColor.value.set(0x4FE3B0).convertSRGBToLinear(); u.uVeinColor.value.set(0x8E2F35).convertSRGBToLinear();
      spMat.needsUpdate = true;
      glowTarget = glowIdle;
    }
    setNight(night);

    function resize(){
      var w = canvas.clientWidth || 300, h = canvas.clientHeight || 260;
      renderer.setSize(w, h, false); camera.aspect = w/h; camera.updateProjectionMatrix();
    }
    var ro = window.ResizeObserver ? new ResizeObserver(resize) : null; if(ro) ro.observe(canvas); resize();

    // on peut le faire tourner du doigt
    canvas.addEventListener("pointerdown", function(e){ drag = {x: e.clientX, y: e.clientY, yaw: yaw, pitch: pitch, moved: false}; });
    window.addEventListener("pointermove", function(e){
      if(!drag) return; var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if(Math.abs(dx) + Math.abs(dy) > 6) drag.moved = true;
      yaw = drag.yaw + dx*0.012; pitch = Math.max(-0.5, Math.min(0.5, drag.pitch + dy*0.006));
    });
    window.addEventListener("pointerup", function(){ if(drag){ canvas.dataset.moved = drag.moved ? "1" : ""; } drag = null; });

    var last = performance.now(), raf = 0, alive = true, t0 = last;
    function frame(now){
      if(!alive) return;
      var dt = Math.min(0.05, (now - last)/1000); last = now;
      if(!drag && !reduce) yaw += spin*dt;
      brain.rotation.y = yaw; tilt.rotation.x = 0.12 + pitch;
      var br = reduce ? 1 : 1 + Math.sin((now - t0)/700)*0.012;   // il respire
      brain.scale.setScalar(br);
      // éclat qui suit la respiration la nuit
      var pulse = night ? Math.sin((now - t0)/700)*0.15 : 0;
      glow += (glowTarget + pulse - glow) * Math.min(1, dt*4);
      mat.userData.u.uGlow.value = Math.max(0, glow);
      // étincelles
      for(var i=0;i<SP;i++){
        var s = sparks[i], arr = surf[s.h];
        s.t += dt*s.sp*(diving ? 3 : 1); s.life -= dt;
        if(s.t >= 1){ if(s.life < 0){ respawn(s); s.life = 2 + Math.random()*5; } else respawn(s, true); }
        var a = s.a*3, b = s.b*3, k = s.t, sideOff = s.h ? 1 : -1;
        spPos[i*3]   = (arr[a]   + (arr[b]  -arr[a]  )*k) * 1.015;
        spPos[i*3+1] = (arr[a+1] + (arr[b+1]-arr[a+1])*k) * 1.015;
        spPos[i*3+2] = (arr[a+2] + (arr[b+2]-arr[a+2])*k) * 1.015;
      }
      spGeo.attributes.position.needsUpdate = true;
      spMat.opacity = night ? 1 : 0.85;
      // la plongée
      if(diving){
        diveT = Math.min(1, diveT + dt/1.15);
        var e = diveT*diveT*(3 - 2*diveT);
        camera.position.z = 3.3 - e*2.85; camera.position.y = 0.1 - e*0.05;
        spin = 0.12 + e*1.6;
      }
      renderer.render(scene, camera);
      raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);

    return {
      setNight: setNight,
      dive: function(){ diving = 1; diveT = 0; glowTarget = night ? 4 : 2.2; },
      reset: function(){ diving = 0; diveT = 0; camera.position.set(0, 0.1, 3.3); spin = 0.12; glowTarget = glowIdle; },
      wake: function(){ glowTarget = night ? 2.2 : 1.4; },
      destroy: function(){ alive = false; cancelAnimationFrame(raf); if(ro) ro.disconnect(); renderer.dispose(); }
    };
  }

  window.KapokBrain = {create: create};
})();
