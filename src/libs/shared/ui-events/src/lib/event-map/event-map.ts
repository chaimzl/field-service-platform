import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  input,
  OnDestroy,
  signal,
  viewChild,
} from '@angular/core';
import type { EventLocation } from '@field-service/shared/api-models';
import { Icon } from '@field-service/shared/ui-design-system';
import * as L from 'leaflet';

const ZOOM = 16;
const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

/**
 * The red pin, drawn in CSS so it follows the theme colours.
 * עברית: הסיכה האדומה, מצוירת כך שהיא עוקבת אחרי צבעי ערכת העיצוב.
 */
const PIN_ICON = L.divIcon({
  className: '',
  iconSize: [34, 42],
  iconAnchor: [17, 40],
  html: `
    <svg viewBox="0 0 34 42" width="34" height="42" style="filter: drop-shadow(0 6px 5px rgba(0,0,0,.3))">
      <path d="M17 40.5S31 26.5 31 16A14 14 0 1 0 3 16c0 10.5 14 24.5 14 24.5Z"
            fill="var(--fs-crit)" stroke="#fff" stroke-width="2.5" />
      <circle cx="17" cy="16" r="5" fill="#fff" />
    </svg>`,
});

/**
 * A street map (OpenStreetMap) centred on the event's location, with a pin and the address.
 * The map can be dragged; "מרכוז" brings the pin back to the centre.
 * Give the component a height, for example `<fs-event-map class="h-[390px]" ...>`.
 *
 * עברית: מפת רחובות (OpenStreetMap) ממורכזת על מיקום האירוע, עם סיכה וכתובת.
 * אפשר לגרור את המפה; כפתור המרכוז מחזיר את הסיכה למרכז.
 * יש לתת לקומפוננטה גובה באמצעות מחלקה.
 */
@Component({
  selector: 'fs-event-map',
  imports: [Icon],
  templateUrl: './event-map.html',
  host: {
    class: 'relative isolate block overflow-hidden rounded-2xl border border-line-strong bg-surface-2 shadow-popover',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EventMap implements OnDestroy {
  readonly location = input.required<EventLocation>();

  private readonly mapElement = viewChild.required<ElementRef<HTMLElement>>('map');
  private readonly map = signal<L.Map | null>(null);
  private readonly marker = L.marker([0, 0], { icon: PIN_ICON, interactive: false });

  /**
   * Leaflet notices only a change in the window's size. The map's own box can change without one
   * (the page above it grows), so the map is told about every change of its box.
   * עברית: Leaflet מבחין רק בשינוי גודל החלון. התיבה של המפה יכולה להשתנות גם בלעדיו
   * (העמוד שמעליה גדל), ולכן מעדכנים את המפה על כל שינוי בגודל התיבה שלה.
   */
  private readonly resizeObserver = new ResizeObserver(() => this.map()?.invalidateSize());

  /**
   * True after the user dragged the map away from the pin.
   * עברית: true אחרי שהמשתמש גרר את המפה הרחק מהסיכה.
   */
  protected readonly moved = signal(false);

  protected readonly hasCoordinates = computed(() => this.coordinates() !== null);
  protected readonly coordinatesText = computed(() => {
    const point = this.coordinates();
    return point ? `${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}` : '';
  });

  private readonly coordinates = computed(() => {
    const { latitude, longitude } = this.location();
    return latitude != null && longitude != null ? L.latLng(latitude, longitude) : null;
  });

  constructor() {
    afterNextRender(() => this.map.set(this.createMap()));

    // Follow the location: when another event is shown, move the pin and the view.
    // עברית: עוקבים אחרי המיקום: כשמוצג אירוע אחר, מזיזים את הסיכה ואת התצוגה.
    effect(() => {
      const map = this.map();
      const point = this.coordinates();
      if (!map || !point) return;

      this.marker.setLatLng(point).addTo(map);
      map.setView(point, ZOOM, { animate: false });
      this.moved.set(false);
    });
  }

  ngOnDestroy(): void {
    this.resizeObserver.disconnect();
    this.map()?.remove();
  }

  protected recenter(): void {
    const point = this.coordinates();
    if (point) this.map()?.setView(point, ZOOM);
    this.moved.set(false);
  }

  private createMap(): L.Map {
    const map = L.map(this.mapElement().nativeElement, {
      zoomControl: false,
      attributionControl: false,
      scrollWheelZoom: false,
    });
    L.tileLayer(TILE_URL, { maxZoom: 19 }).addTo(map);
    L.control.scale({ imperial: false, position: 'topright' }).addTo(map);
    map.on('dragend', () => this.moved.set(true));
    this.resizeObserver.observe(this.mapElement().nativeElement);
    return map;
  }
}
