'use client';

import { useState } from 'react';

const steps = [6240, 8520, 5110, 7340, 9860, 11520, 7680];
const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const peak = Math.max(...steps);
const average = Math.round(steps.reduce((sum, value) => sum + value, 0) / steps.length);
const format = (value: number) => value.toLocaleString('en-US');

export function SampleWeek() {
  const [selected, setSelected] = useState(5);
  return (
    <figure className="min-w-0 rounded-2xl bg-teal-950 text-teal-50 p-5 sm:p-8">
      <figcaption className="flex flex-wrap justify-between gap-2 text-sm">
        <span>Daily steps</span>
        <span className="text-teal-200">Sample week</span>
      </figcaption>
      <p aria-live="polite" aria-atomic="true" className="mt-4 flex flex-wrap items-baseline gap-3">
        <strong className="text-4xl font-medium tabular-nums">{format(steps[selected])}</strong>
        <span>{days[selected]}</span>
      </p>
      <div className="grid grid-cols-7 mt-4" role="group" aria-label="Select a day to inspect">
        {days.map((day, index) => (
          <button
            key={day}
            type="button"
            className="flex flex-col items-center justify-end min-w-0 h-36 gap-2 rounded focus-visible:outline-2 focus-visible:outline-white hover:bg-white/10"
            aria-label={day + ', ' + format(steps[index]) + ' steps'}
            aria-pressed={selected === index}
            onClick={() => setSelected(index)}
          >
            <span
              className={'block w-1/2 rounded-t ' + (selected === index ? 'bg-lime-200' : 'bg-teal-500')}
              style={{ height: (steps[index] / peak) * 72 + '%' }}
            />
            <span className={'text-xs ' + (selected === index ? 'text-lime-200 underline underline-offset-4' : '')}>
              {day.slice(0, 3)}
            </span>
          </button>
        ))}
      </div>
      <p className="mt-5 border-t border-teal-700 pt-3 text-sm text-teal-100">
        Daily average · {format(average)} steps
      </p>
    </figure>
  );
}
