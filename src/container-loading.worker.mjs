import {
  calculateContainer,
  calculateMixedContainer,
  calculatePalletizedContainer,
  containerPresets,
} from './container-loading-model.mjs';

self.onmessage = ({ data }) => {
  try {
    if (data.mode === 'pallet') {
      const checked = calculatePalletizedContainer(data);
      const comparison = checked.result
        ? Object.keys(containerPresets).map(type => ({
            type,
            ...(type === data.type ? checked : calculatePalletizedContainer({ ...data, type, container: { ...containerPresets[type] } })),
          }))
        : [];
      self.postMessage({ ...checked, comparison });
      return;
    }
    if (data.mode === 'mixed') {
      const checked = calculateMixedContainer(data);
      const comparison = checked.result
        ? Object.keys(containerPresets).map(type => ({
            type,
            ...(type === data.type ? checked : calculateMixedContainer({ ...data, type, container: { ...containerPresets[type] } })),
          }))
        : [];
      self.postMessage({ ...checked, comparison });
      return;
    }
    const checked = calculateContainer(data);
    const comparison = checked.result
      ? Object.keys(containerPresets).map(type => ({
          type,
          ...(type === data.type ? checked : calculateContainer({ ...data, type, container: { ...containerPresets[type] } })),
        }))
      : [];
    self.postMessage({ ...checked, comparison });
  } catch {
    self.postMessage({ failed: true });
  }
};
