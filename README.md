# mongolt

MongoDB-compatible driver for SQLite/libsql. Drop-in replacement for the MongoDB Node.js driver with SQLite backend and vector search support.

## Installation

```bash
bun add mongolt
# or
npm install mongolt
```

## Quick Start

```typescript
import { MongoClient, ObjectId } from 'mongolt'

// Connect to in-memory SQLite
const client = await MongoClient.connect('mongolt:memory:')

// Or connect to a file
// const client = await MongoClient.connect('mongolt:file:./data.db')

// Or connect to libsql/Turso
// const client = await MongoClient.connect('libsql://your-db.turso.io')

const db = client.db('mydb')
const users = db.collection('users')

// Insert documents
await users.insertOne({ name: 'Alice', age: 30 })
await users.insertMany([
  { name: 'Bob', age: 25 },
  { name: 'Charlie', age: 35 }
])

// Query documents
const user = await users.findOne({ name: 'Alice' })
const adults = await users.find({ age: { $gte: 18 } }).toArray()

// Update documents
await users.updateOne({ name: 'Alice' }, { $set: { age: 31 } })

// Delete documents
await users.deleteOne({ name: 'Bob' })

// Close connection
await client.close()
```

## Connection Strings

```typescript
// In-memory SQLite
MongoClient.connect('mongolt:memory:')

// Local file
MongoClient.connect('mongolt:file:./data.db')
MongoClient.connect('mongolt:///path/to/file.db')

// libsql/Turso
MongoClient.connect('libsql://your-db.turso.io', {
  authToken: 'your-token'
})
```

## Features

### Query Operators

- **Comparison**: `$eq`, `$ne`, `$gt`, `$gte`, `$lt`, `$lte`, `$in`, `$nin`
- **Logical**: `$and`, `$or`, `$not`, `$nor`
- **Element**: `$exists`, `$type`
- **Evaluation**: `$regex`, `$mod`, `$expr`
- **Array**: `$all`, `$elemMatch`, `$size`
- **Bitwise**: `$bitsAllSet`, `$bitsAnySet`, `$bitsAllClear`, `$bitsAnyClear`

### Update Operators

- **Field**: `$set`, `$unset`, `$inc`, `$mul`, `$min`, `$max`, `$rename`, `$setOnInsert`, `$currentDate`
- **Array**: `$push`, `$pop`, `$pull`, `$addToSet`, `$each`, `$position`, `$slice`, `$sort`

### Aggregation Pipeline

- `$match`, `$project`, `$group`, `$sort`, `$limit`, `$skip`
- `$lookup`, `$unwind`, `$addFields`, `$set`, `$unset`
- `$count`, `$facet`, `$bucket`, `$bucketAuto`
- `$sample`, `$sortByCount`, `$replaceRoot`, `$replaceWith`
- `$redact`, `$out`, `$merge`

### Indexes

```typescript
// Create indexes
await collection.createIndex({ email: 1 }, { unique: true })
await collection.createIndex({ name: 1, age: -1 })

// List indexes
const indexes = await collection.listIndexes().toArray()

// Drop indexes
await collection.dropIndex('email_1')
```

### BSON Types

```typescript
import { ObjectId, Binary, UUID, Long, Decimal128, Timestamp, MinKey, MaxKey } from 'mongolt'

const doc = {
  _id: new ObjectId(),
  uuid: new UUID(),
  binary: new Binary(Buffer.from('data')),
  bigInt: new Long('9007199254740993'),
  decimal: new Decimal128('123.456'),
  timestamp: new Timestamp({ t: Date.now(), i: 1 })
}
```

## API Compatibility

mongolt aims to be API-compatible with the [MongoDB Node.js driver](https://mongodb.github.io/node-mongodb-native/). Most common operations work identically:

```typescript
// Works the same in both MongoDB and mongolt
const cursor = collection.find({ status: 'active' })
  .sort({ createdAt: -1 })
  .limit(10)
  .skip(20)

for await (const doc of cursor) {
  console.log(doc)
}
```

## License

MIT
