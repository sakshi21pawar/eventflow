import dns from 'node:dns/promises';
import ipaddr from 'ipaddr.js';

const LOCAL_HOSTNAMES = new Set(['localhost', 'localhost.localdomain']);

const normalizeHostname = (hostname) => hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');

export const isPublicAddress = (address) => {
  try {
    // ipaddr.js labels globally routable addresses as "unicast". This excludes
    // loopback, private, link-local, multicast, mapped, transition and reserved ranges.
    return ipaddr.parse(address).range() === 'unicast';
  } catch {
    return false;
  }
};

/**
 * Validates an HTTP(S) target and resolves its hostname. Callers making a
 * request must pin one of the returned addresses to avoid DNS rebinding.
 */
export const resolvePublicHttpUrl = async (input, lookup = dns.lookup) => {
  let url;
  try {
    url = new URL(input);
  } catch {
    throw new Error('Webhook URL must be a valid HTTP or HTTPS URL.');
  }

  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new Error('Webhook URL must use HTTP or HTTPS.');
  }
  if (url.username || url.password) {
    throw new Error('Webhook URL must not contain embedded credentials.');
  }

  const hostname = normalizeHostname(url.hostname);
  if (
    !hostname ||
    LOCAL_HOSTNAMES.has(hostname) ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local')
  ) {
    throw new Error('Webhook URL cannot target localhost or a local hostname.');
  }

  let addresses;
  if (ipaddr.isValid(hostname)) {
    addresses = [{ address: hostname, family: ipaddr.parse(hostname).kind() === 'ipv4' ? 4 : 6 }];
  } else {
    try {
      addresses = await lookup(hostname, { all: true, verbatim: true });
    } catch {
      throw new Error('Webhook hostname could not be resolved.');
    }
  }

  if (!addresses.length || addresses.some(({ address }) => !isPublicAddress(address))) {
    throw new Error('Webhook hostname must resolve only to public IP addresses.');
  }

  return { url, addresses, hostname };
};

export default resolvePublicHttpUrl;
