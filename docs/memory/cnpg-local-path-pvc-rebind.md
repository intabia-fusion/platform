# CNPG PVC on local-path: size and rebind

- `local-path` does not enforce the PVC size: the PV is a directory on the node filesystem,
  `spec.capacity` is metadata. A 2Gi PVC can use the whole disk; `allowVolumeExpansion: false`
  makes `helm upgrade` with a larger `postgres.storage` fail with
  `only dynamically provisioned pvc can be resized`.
- Rebind without a dump: hibernate the Cluster (`cnpg.io/hibernation=on`, wait for the pod to go
  and `.status.conditions[type=cnpg.io/hibernation].status=True`), set the PV `Retain`, delete
  the PVC, create a new PVC with the same name and `volumeName`, then set
  `cnpg.io/hibernation=off`. The PGDATA directory stays in place.
- The operator only adopts the recreated PVC with its internal bookkeeping. Labels:
  `cnpg.io/cluster`, `cnpg.io/instanceName`, `cnpg.io/instanceRole`, `cnpg.io/pvcRole=PG_DATA`.
  Annotations: `cnpg.io/nodeSerial`, `cnpg.io/operatorVersion`, `cnpg.io/pvcStatus=ready`.
  OwnerRef to the Cluster. Without them: `Cluster is unrecoverable and needs manual intervention`
  and `refusing to create the primary instance because the cluster already initialized`.
- Set the PV `Retain` before deleting the PVC; otherwise local-path removes the directory.
