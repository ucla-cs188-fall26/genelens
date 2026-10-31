// Shared by picked 3D record cards and lightweight pointer tooltips.
export function popupPosition({x,y,width,height,left=12,top=40,right,bottom,gap=18}) {
  const availableWidth=Math.max(1,right-left),availableHeight=Math.max(1,bottom-top);
  width=Math.min(width,availableWidth);height=Math.min(height,availableHeight);
  const preferredX=x+gap+width<=right?x+gap:x-gap-width;
  return {left:Math.max(left,Math.min(right-width,preferredX)),top:Math.max(top,Math.min(bottom-height,y-24)),width,height};
}

export function scenePopupBounds(scene) {
  const rect=scene.getBoundingClientRect();
  // An embedded read-only viewport must not avoid chrome behind its modal.
  // Ordinary workspace scenes retain their existing document-wide bounds.
  const root=scene.closest('[data-scene-popup-root]')||scene.ownerDocument||document;
  const dock=root.querySelector('.studio-bottom-dock');
  const dockRect=dock?.getBoundingClientRect();
  const inspectorRect=root.querySelector('.inspector')?.getBoundingClientRect();
  const right=inspectorRect?.width&&inspectorRect.left>rect.left&&inspectorRect.left<rect.right&&inspectorRect.bottom>rect.top
    ?inspectorRect.left-rect.left-8:rect.width-12;
  const bottom=dockRect&&dockRect.width&&dockRect.height&&dockRect.top<rect.bottom&&dockRect.bottom>rect.top
    ?Math.max(80,dockRect.top-rect.top-8):rect.height-40;
  return {rect,left:Math.min(60,rect.width/5),top:40,right,bottom};
}

export function clippedPopupObstacle(rect,bounds,padding=6) {
  if(!rect.width||!rect.height)return null;
  const left=Math.max(bounds.left,rect.left-bounds.rect.left-padding),top=Math.max(bounds.top,rect.top-bounds.rect.top-padding);
  const right=Math.min(bounds.right,rect.right-bounds.rect.left+padding),bottom=Math.min(bounds.bottom,rect.bottom-bounds.rect.top+padding);
  return right>left&&bottom>top?{left,top,width:right-left,height:bottom-top}:null;
}

/** Screen-space chrome can cover HTML cards even though it is outside WebGL. */
export function scenePopupObstacles(scene,bounds) {
  const root=scene.closest('[data-scene-popup-root]')||scene.closest('.studio-app');
  if(!root)return [];
  return [...root.querySelectorAll('.viewer-toolbar,.view-footer,.viewport-title,.genome-context,.scene-heading,.studio-toolrail,.annotation-help,.first-use-hints,.scene-evidence-browser,.scene-view-information,.automation-panel,.exact-tools,.scene-sequence-lens,.tool-drawer,.recovery-attention-badge')]
    .filter(node=>node.getClientRects().length)
    .map(node=>clippedPopupObstacle(node.getBoundingClientRect(),bounds)).filter(Boolean);
}
