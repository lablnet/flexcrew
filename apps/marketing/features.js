/** Filter the static directory without making its links or content depend on JavaScript. */
function initializeFeatureFilters() {
  const controls=document.querySelector('.feature-controls');
  if(!controls) return;
  controls.hidden=false;
  const cards=[...document.querySelectorAll('[data-feature-card]')];
  const search=controls.querySelector('input[type="search"]');
  let status='all';let category='all';
  const update=()=>{
    const query=search.value.trim().toLocaleLowerCase();
    let visible=0;
    for(const card of cards) {
      card.hidden=!(status==='all' || card.dataset.status===status) || !(category==='all' || card.dataset.category===category) || !card.dataset.search.includes(query);
      if(!card.hidden) visible++;
    }
    for(const group of document.querySelectorAll('[data-feature-group]')) group.hidden=![...group.querySelectorAll('[data-feature-card]')].some(card=>!card.hidden);
    controls.querySelector('.feature-results').textContent=`${visible} ${visible===1?'feature':'features'} found`;
    document.querySelector('.feature-empty').hidden=visible!==0;
  };
  search.addEventListener('input',update);
  for(const button of controls.querySelectorAll('[data-status-filter], [data-category-filter]')) button.addEventListener('click',()=>{
    const isStatus=button.hasAttribute('data-status-filter');
    const attribute=isStatus?'data-status-filter':'data-category-filter';
    if(isStatus) status=button.dataset.statusFilter; else category=button.dataset.categoryFilter;
    for(const peer of controls.querySelectorAll(`[${attribute}]`)) peer.setAttribute('aria-pressed',String(peer===button));
    update();
  });
}

/** Keep a designed SVG visible until a real, owner-supplied screenshot successfully loads. */
function initializeScreenshotSlots() {
  const load=image=>{
    const screenshot=new Image();
    screenshot.onload=()=>{image.src=screenshot.src;image.closest('figure').classList.add('has-screenshot');image.closest('figure').querySelector('.feature-shot-bar span:last-child').textContent='PRODUCT CAPTURE';};
    screenshot.src=image.dataset.screenshot;
  };
  const images=[...document.querySelectorAll('img[data-screenshot]')];
  if(!('IntersectionObserver' in window)) {images.forEach(load);return;}
  const observer=new IntersectionObserver(entries=>{for(const entry of entries) if(entry.isIntersecting) {load(entry.target);observer.unobserve(entry.target);}},{rootMargin:'200px'});
  images.forEach(image=>observer.observe(image));
}
initializeFeatureFilters();
initializeScreenshotSlots();
