// Render alternate entry points at build time. All three views share the same
// versioned scripts, workers, textures and cache keys under /airport/.
const views = [
  ['terminal-map', 'inside', 'Barbara Jordan Terminal Map – Austin Airport in 3D',
    'Walk through the Barbara Jordan Terminal at Austin-Bergstrom International Airport. Find a gate and explore nearby shops and restaurants in 3D.',
    'Find a gate and explore nearby shops and restaurants.'],
  ['runways', 'runways', 'Austin Airport Plane Spotting – Both Runways in 3D',
    'Watch both runways at Austin-Bergstrom International Airport from above. Follow an aircraft as it taxis, takes off or lands in the Open AUS model.',
    'See both runways from above and follow an aircraft.']
];

export function entryPages(viewer) {
  return new Map(views.map(([path, entry, heading, description, subtitle]) => {
    const url = 'https://openausairport.com/' + path + '/';
    const title = heading + ' | Open AUS';
    const page = viewer
      .replace('<head>', '<head>\n<base href="/airport/">')
      .replace('<body ', '<body data-entry="' + entry + '" ')
      .replace(/<title>.*?<\/title>/, '<title>' + title + '</title>')
      .replace(/(<link rel="canonical" href="|<meta property="og:url" content=")[^"]+"/g, '$1' + url + '"')
      .replace(/(<meta property="og:title" content=")[^"]+"/, '$1' + title + '"')
      .replace(/(<meta (?:name="description"|property="og:description") content=")[^"]+"/g, '$1' + description + '"')
      .replace(/<h1>[^<]+<\/h1>\s*<p>[^<]+<\/p>/, '<h1>' + heading + '</h1>\n    <p>' + description + '</p>')
      .replace(/<p class="sub">.*?<\/p>/, '<p class="sub">' + subtitle + '</p>');
    if (!page.includes('data-entry="' + entry + '"') || !page.includes('<base href="/airport/">'))
      throw Error('Missing viewer entry markup for ' + path);
    return [path, page];
  }));
}
