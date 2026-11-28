import { useMutation } from '@tanstack/react-query';
import type L from 'leaflet';
import { useState, type SubmitEvent } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { orderApi } from '../api/clients';
import type { components } from '../api/generated/order';
import { dataOf, problemOf } from '../api/request';
import { errorBanner } from '../ui/banner';
import { primaryButton } from '../ui/buttons';
import { FieldError } from '../ui/FieldError';
import { fieldErrorId } from '../ui/fieldErrorId';
import { addCustomer } from './customerStore';
import { PinPicker } from './PinPicker';

type Field = 'name' | 'address' | 'location';
type FieldErrors = Partial<Record<Field, string>>;

/** Fields in the order the form shows them, so the first failed one takes focus. */
const FIELDS: Field[] = ['name', 'address', 'location'];

/** One sentence per field, for a missing value here or any rejection of it by order-service. */
const FIELD_ERRORS: Record<Field, string> = {
  name: 'Enter a name, up to 200 characters.',
  address: 'Enter an address, up to 500 characters.',
  location: 'Click the map inside the circle to pin the delivery address.',
};

/** order-service's field names (CreateCustomer) to this form's fields: the pin carries both coordinates. */
const SERVICE_FIELDS: Record<string, Field> = { name: 'name', address: 'address', lat: 'location', lng: 'location' };

/**
 * The fields a VALIDATION_FAILED response (the failure's cause) rejects, or null when the failure is anything else
 * (or names a field this form does not have), which the form reports as a whole.
 */
function rejectedFields(failure: Error): FieldErrors | null {
  const problem = problemOf(failure);
  if (problem?.code !== 'VALIDATION_FAILED' || !problem.errors?.length) return null;
  const errors: FieldErrors = {};
  for (const { field } of problem.errors) {
    const ours = field === undefined ? undefined : SERVICE_FIELDS[field];
    if (!ours) return null;
    errors[ours] = FIELD_ERRORS[ours];
  }
  return errors;
}

function focusFirst(errors: FieldErrors) {
  const first = FIELDS.find((field) => errors[field]);
  if (first) document.getElementById(first)?.focus();
}

/**
 * Create customer (M9-3): a name, an address and a pin in the demo area. The new customer is remembered in this
 * browser and becomes the current one; then the merchants open, to order from, or the page that sent the visitor here:
 * the navigation state's `returnTo` names its path and the state to open it with, as a merchant's menu sends a visitor
 * who places an order first and gets its chosen quantities back.
 */
export function CreateCustomerPage() {
  const navigate = useNavigate();
  const returnTo = (useLocation().state as { returnTo?: { pathname?: unknown; state?: unknown } } | null)?.returnTo;
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [pin, setPin] = useState<L.LatLng | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});

  const create = useMutation({
    mutationFn: async (body: components['schemas']['CreateCustomer']) => {
      const { id, name } = await dataOf(orderApi.POST('/customers', { body }));
      if (id === undefined || name === undefined) throw new Error('POST /customers answered without an id and name');
      return { id, name };
    },
    onSuccess: (customer) => {
      addCustomer(customer);
      const back = returnTo?.pathname;
      void navigate(typeof back === 'string' && back.startsWith('/') ? back : '/', { state: returnTo?.state });
    },
    onError: (failure) => {
      const rejected = rejectedFields(failure) ?? {};
      setErrors(rejected);
      focusFirst(rejected);
    },
  });

  function submit(event: SubmitEvent) {
    event.preventDefault();
    if (create.isPending) return;
    const missing: FieldErrors = {};
    if (!name.trim()) missing.name = FIELD_ERRORS.name;
    if (!address.trim()) missing.address = FIELD_ERRORS.address;
    if (!pin) missing.location = FIELD_ERRORS.location;
    setErrors(missing);
    if (!pin || missing.name || missing.address) {
      create.reset();
      focusFirst(missing);
      return;
    }
    create.mutate({ name: name.trim(), address: address.trim(), lat: pin.lat, lng: pin.lng });
  }

  const failedAsWhole = create.isError && Object.keys(errors).length === 0;

  return (
    <>
      <title>Create customer · Dropoff</title>
      <h1 className="text-h1 font-medium">Create customer</h1>
      <form noValidate onSubmit={submit} className="mt-8 flex max-w-2xl flex-col gap-6">
        <TextField
          id="name"
          label="Name"
          autoComplete="name"
          maxLength={200}
          value={name}
          onChange={setName}
          error={errors.name}
        />
        <TextField
          id="address"
          label="Address"
          autoComplete="street-address"
          maxLength={500}
          value={address}
          onChange={setAddress}
          error={errors.address}
        />
        <PinPicker id="location" pin={pin} onPin={setPin} error={errors.location} />
        {/* Next to the button just pressed, so it is in view on a phone too. */}
        {failedAsWhole && (
          <p role="alert" className={errorBanner}>
            The customer could not be created; check that the services are running, then try again.
          </p>
        )}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <button
            type="submit"
            aria-disabled={create.isPending}
            className={primaryButton}
          >
            Create customer
          </button>
          {create.isPending && <p role="status">Creating customer</p>}
        </div>
      </form>
    </>
  );
}

/** A labelled text input with its error sentence under it, checked on submit (DESIGN.md, Fields). */
function TextField({
  id,
  label,
  autoComplete,
  maxLength,
  value,
  onChange,
  error,
}: {
  id: string;
  label: string;
  autoComplete: string;
  maxLength: number;
  value: string;
  onChange: (value: string) => void;
  error: string | undefined;
}) {
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="font-medium">
        {label}
      </label>
      <input
        id={id}
        value={value}
        autoComplete={autoComplete}
        maxLength={maxLength}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? fieldErrorId(id) : undefined}
        onChange={(event) => {
          onChange(event.target.value);
        }}
        className="h-12 rounded-control border border-line bg-bg px-4 aria-invalid:border-danger"
      />
      <FieldError fieldId={id} error={error} />
    </div>
  );
}
