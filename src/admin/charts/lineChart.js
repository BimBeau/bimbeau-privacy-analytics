const LINE_CHART_MAX_Y_INTERVALS = 4;
const EMPTY_CHART_Y_TICK_STEP = 5;

/**
 * Step between two y-axis ticks: 1, 2, 2.5 or 5 times a power of ten, whole numbers only, with
 * at most LINE_CHART_MAX_Y_INTERVALS intervals up to the highest value.
 *
 * @param {number} maxValue Highest value of the chart.
 * @return {number} Tick step.
 */
const resolveYTickStep = (maxValue) => {
  if (maxValue <= 0) {
    return EMPTY_CHART_Y_TICK_STEP;
  }

  const roughStep = maxValue / LINE_CHART_MAX_Y_INTERVALS;
  if (roughStep <= 1) {
    return 1;
  }

  const magnitude = Math.pow(10, Math.floor(Math.log10(roughStep)));
  const factors = magnitude >= 10 ? [1, 2, 2.5, 5, 10] : [1, 2, 5, 10];
  const factor = factors.find((candidate) => candidate * magnitude >= roughStep);
  return (factor ?? 10) * magnitude;
};

const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

const buildSmoothPath = (points, smoothing = 0.2, bounds = null) => {
  if (points.length === 0) {
    return "";
  }

  const controlPoint = (current, previous, next, reverse = false) => {
    const previousPoint = previous || current;
    const nextPoint = next || current;
    const length = Math.hypot(
      nextPoint.x - previousPoint.x,
      nextPoint.y - previousPoint.y,
    );
    const angle =
      Math.atan2(nextPoint.y - previousPoint.y, nextPoint.x - previousPoint.x) +
      (reverse ? Math.PI : 0);
    const controlLength = length * smoothing;

    const boundedY = bounds
      ? clamp(
          current.y + Math.sin(angle) * controlLength,
          bounds.minY,
          bounds.maxY,
        )
      : current.y + Math.sin(angle) * controlLength;

    return {
      x: current.x + Math.cos(angle) * controlLength,
      y: boundedY,
    };
  };

  return points.reduce((path, point, index, allPoints) => {
    if (index === 0) {
      return `M ${point.x} ${point.y}`;
    }

    const previousPoint = allPoints[index - 1];
    const nextPoint = allPoints[index + 1];
    const controlPointStart = controlPoint(
      previousPoint,
      allPoints[index - 2],
      point,
    );
    const controlPointEnd = controlPoint(point, previousPoint, nextPoint, true);

    return `${path} C ${controlPointStart.x} ${controlPointStart.y} ${controlPointEnd.x} ${controlPointEnd.y} ${point.x} ${point.y}`;
  }, "");
};

export { buildSmoothPath, resolveYTickStep };
