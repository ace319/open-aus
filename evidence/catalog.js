// Shared by the visitor form, the review desk and the Worker.
export const gates = Array.from({length:37}, (_,i) => 'Gate '+(i+1));
export const areas = ['Unassigned',...gates, 'Terminal exterior','Terminal interior','Arrivals','Departures',
  'Parking','Control tower','Runways','Cargo','Aircraft gallery','Other airport location'];
export const subjects = ['Unassigned','Gate signage','Jet bridge','Building details','Ground equipment',
  'Aircraft markings','Airport branding','Interior details','Lighting','Other'];
export const steps = {
  Submitted:['Reviewed','Rejected'], Reviewed:['Accepted','Rejected'],
  Accepted:['Modeled','Reviewed','Rejected'], Modeled:['Verified','Reviewed','Rejected'],
  Verified:['Reviewed','Rejected'], Rejected:[]
};
export const permission = {
  Photo:'By submitting, you confirm that you have the right to share these photographs and grant Open AUS permission to use them to develop and improve the project.',
  Correction:'By submitting, you allow Open AUS to use your observation to improve the model.'
};
export const maxPhotos=15;
export const batchBytes=12*1024*1024;
export const maxBytes = 2*1024*1024;
