import time
import redis
import psycopg2
import os

# Connect to Redis and DB
r = redis.Redis.from_url(os.getenv('REDIS_URL', 'redis://localhost:6379'))
db_conn = psycopg2.connect(os.getenv('DATABASE_URL', 'postgresql://postgres:password@localhost:5432/taskflow'))

def execute_task(task_id):
    """This function simulates the task execution."""
    print(f"[Worker] Executing task {task_id}")
    # In a real application, this would be the actual job logic.
    # For example, send an email, call an API, process a file.
    time.sleep(2)  # Simulate work
    print(f"[Worker] Task {task_id} completed!")

def main():
    print("Worker started. Polling for tasks...")
    while True:
        try:
            # 1. Get due tasks from Redis Sorted Set
            now = int(time.time() * 1000)  # current time in milliseconds
            task_ids = r.zrangebyscore('scheduled_tasks', 0, now)

            for task_id_bytes in task_ids:
                task_id = task_id_bytes.decode('utf-8')

                # 2. Remove the task from the queue to prevent other workers from grabbing it
                removed = r.zrem('scheduled_tasks', task_id_bytes)
                if not removed:
                    continue  # Another worker already took it

                # 3. Execute the task
                execute_task(task_id)

                # 4. Update task status in the database
                with db_conn.cursor() as cur:
                    cur.execute("UPDATE tasks SET status = 'completed' WHERE id = %s", (task_id,))
                    db_conn.commit()
                print(f"[Worker] Updated status for task {task_id} to 'completed'")

        except Exception as e:
            print(f"Error in worker loop: {e}")
            db_conn.rollback()

        time.sleep(1)  # Poll every second

if __name__ == '__main__':
    main()