// Shared by picked 3D record cards and lightweight pointer tooltips.
export function popupPosition({x,y,width,height,left=12,top=40,right,bottom,gap=18}) {
  const availableWidth=Math.max(1,right-left),availableHeight=Math.max(1,bottom-top);
  width=Math.min(width,availableWidth);height=Math.min(height,availableHeight);
  const preferredX=x+gap+width<=right?x+gap:x-gap-width;
  return {left:Math.max(left,Math.min(right-width,preferredX)),top:Math.max(top,Math.min(bottom-height,y-24)),width,height};
}

export function scenePopupBounds(scene) {
  const rect=scene.getBoundingClientRect();
  const dock=document.querySelector('.studio-bottom-dock');
  const dockRect=dock?.getBoundingClientRect();
  const inspectorRect=document.querySelector('.inspector')?.getBoundingClientRect();
  const right=inspectorRect?.width&&inspectorRect.left>rect.left&&inspectorRect.left<rect.right&&inspectorRect.bottom>rect.top
    ?inspectorRect.left-rect.left-8:rect.width-12;
  const bottom=dockRect&&dockRect.width&&dockRect.height&&dockRect.top<rect.bottom&&dockRect.bottom>rect.top
    ?Math.max(80,dockRect.top-rect.top-8):rect.height-40;
  return {rect,left:Math.min(60,rect.width/5),top:40,right,bottom};
}
