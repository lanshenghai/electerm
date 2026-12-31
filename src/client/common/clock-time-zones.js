const clockTimeZones = ['UTC', ...Intl.supportedValuesOf('timeZone')]
let optionsMinute
let options

export function getClockTimeZoneOptions () {
  const now = new Date()
  const minute = Math.floor(now.getTime() / 60000)
  if (minute === optionsMinute) {
    return options
  }
  options = clockTimeZones.map(value => {
    const formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone: value,
      timeZoneName: 'longOffset'
    })
    const offset = formatter.formatToParts(now)
      .find(part => part.type === 'timeZoneName').value.slice(3) || '+00:00'
    return {
      value,
      label: `${offset} ${value.replaceAll('_', ' ')}`
    }
  })
  optionsMinute = minute
  return options
}
