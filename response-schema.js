(function (root) {
  const skillNames = ['skill1', 'skill2', 'skill3', 'skill4'];
  const fields = Object.freeze({
    karuak: ['time'],
    osiris: ['player', 'attendance'],
    governor: ['player', 'commander', ...skillNames],
  });
  const isTime = value => typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
  const isName = (value, limit) => typeof value === 'string' && value.trim().length > 0 && value.length <= limit;
  const validators = {
    karuak: response => isTime(response.time),
    osiris: response => isName(response.player, 60) && ['yes', 'no'].includes(response.attendance),
    governor: response => isName(response.player, 60) && isName(response.commander, 80)
      && skillNames.every(name => typeof response[name] === 'string' && /^[0-5]$/.test(response[name])),
  };

  function normalize(event, value) {
    if (!Object.hasOwn(fields, event) || !value || typeof value !== 'object') return null;
    const response = Object.fromEntries(fields[event].map(name => [name, typeof value[name] === 'string' ? value[name].trim() : null]));
    return validators[event](response) ? response : null;
  }

  const schema = { fields, skillNames, isTime, normalize };
  if (typeof module === 'object' && module.exports) module.exports = schema;
  else root.KingdomResponses = schema;
})(globalThis);
